var expect = require('chai').expect,
    Collection = require('postman-collection').Collection,
    VariableScope = require('postman-collection').VariableScope,
    Runner = require('../../../index.js').Runner,
    IS_NODE = typeof window === 'undefined',
    server = IS_NODE && require('../../fixtures/servers/_servers');

(IS_NODE ? describe : describe.skip)('custom parallel partition request isolation', function () {
    this.timeout(10 * 1000);

    var httpServer,
        activeRun,
        onRequest;

    before(function (done) {
        httpServer = server.createHTTPServer();
        ['/original', '/old'].forEach(function (path) {
            httpServer.on(path, function (req, res) { onRequest(req, res); });
        });
        httpServer.listen(0, done);
    });

    after(function (done) { httpServer.destroy(done); });
    afterEach(function () { activeRun && activeRun.host.dispose(); });

    function prepare () {
        return new Promise(function (resolve, reject) {
            var collection = new Collection({
                info: { name: 'collection' },
                event: [{ listen: 'prerequest', script: { exec: `
                    pm.request.headers.upsert({ key: 'X-Collection-Script', value: 'ran' });
                ` } }],
                item: [{
                    name: 'folder',
                    auth: { type: 'bearer', bearer: [{ key: 'token', value: 'inherited-token' }] },
                    protocolProfileBehavior: { followRedirects: false },
                    event: [{ listen: 'prerequest', script: { exec: `
                        pm.request.headers.upsert({ key: 'X-Folder-Script', value: 'ran' });
                    ` } }],
                    item: [{
                        id: 'request-item',
                        name: 'request',
                        request: httpServer.url + '/original',
                        event: [{ listen: 'prerequest', script: { exec: `
                            pm.request.headers.upsert({ key: 'X-Partition', value: pm.variables.get('mode') });
                            if (pm.variables.get('mode') === 'old') {
                                pm.request.url.update('${httpServer.url}/old');
                                pm.request.headers.upsert({ key: 'X-Old-Request', value: 'stale' });
                            }
                        ` } }]
                    }]
                }]
            });

            new Runner().run(collection, {
                customParallelIterations: true,
                timeout: { global: 0 }
            }, function (err, run) {
                if (err) { return reject(err); }

                var items = [],
                    errors = [];

                activeRun = run;
                run.start({
                    start () { resolve({ run, items, errors }); },
                    beforeItem (err, cursor, item) {
                        err && errors.push(err);
                        items.push(item);
                    },
                    request (err) { err && errors.push(err); },
                    script (err) { err && errors.push(err); },
                    exception (cursor, err) { errors.push(err); }
                });
            });
        });
    }

    function start (run, mode, index = 0) {
        return new Promise(function (resolve, reject) {
            run.startParallelIteration(index, new VariableScope({ values: [{ key: 'mode', value: mode }] }),
                function (err) { err ? reject(err) : resolve(); });
        });
    }

    function stop (run) {
        return new Promise(function (resolve, reject) {
            run.stopParallelIteration(0, function (err) { err ? reject(err) : resolve(); });
        });
    }

    function expectFreshRequest (request) {
        expect(request.url).to.equal('/original');
        expect(request.headers['x-old-request']).to.be.undefined;
        expect(request.headers['x-collection-script']).to.equal('ran');
        expect(request.headers['x-folder-script']).to.equal('ran');
        expect(request.headers.authorization).to.equal('Bearer inherited-token');
    }

    it('starts from the original request after a stopped HTTP request settles', async function () {
        var prepared = await prepare(),
            firstResponse,
            requests = [],
            firstRequest = new Promise(function (resolve) {
                onRequest = function (req, res) {
                    requests.push(req);
                    if (requests.length === 1) {
                        firstResponse = res;

                        return resolve();
                    }

                    res.end('new request');
                };
            }),
            first = start(prepared.run, 'old');

        await firstRequest;
        await stop(prepared.run);
        firstResponse.end('old request');
        await first;
        await start(prepared.run, 'fresh');

        expect(prepared.errors).to.be.empty;
        expect(requests).to.have.lengthOf(2);
        expect(requests[0].url).to.equal('/old');
        expectFreshRequest(requests[1]);
        expect(prepared.run.state.items[0].request.url.toString()).to.equal(httpServer.url + '/original');
    });

    it('isolates an immediate replacement from late completion and preserves inherited context', async function () {
        var prepared = await prepare(),
            firstResponse,
            replacementResponse,
            replacementRequest,
            replacement,
            request,
            firstRequest = new Promise(function (resolve) {
                onRequest = function (req, res) {
                    firstResponse = res;
                    resolve();
                };
            }),
            first = start(prepared.run, 'old');

        await firstRequest;
        await stop(prepared.run);
        replacementRequest = new Promise(function (resolve) {
            onRequest = function (req, res) {
                replacementResponse = res;
                resolve(req);
            };
        });
        replacement = start(prepared.run, 'fresh');
        request = await replacementRequest;

        firstResponse.end('old request finishes while replacement is in flight');
        await first;
        replacementResponse.end('replacement');
        await replacement;

        expect(prepared.errors).to.be.empty;
        expectFreshRequest(request);
        expect(prepared.items[0]).to.not.equal(prepared.items[1]);
        prepared.items.forEach(function (item) {
            expect(item.id).to.equal('request-item');
            expect(item.getPath()).to.eql(['collection', 'folder', 'request']);
            expect(item.getProtocolProfileBehaviorResolved()).to.include({ followRedirects: false });
        });
        expect(prepared.run.state.items[0].request.url.toString()).to.equal(httpServer.url + '/original');
    });

    it('keeps concurrent partitions from sharing request mutations', async function () {
        var prepared = await prepare(),
            firstResponse,
            requests = [],
            firstRequest = new Promise(function (resolve) {
                onRequest = function (req, res) {
                    requests.push(req);
                    if (requests.length === 1) {
                        firstResponse = res;

                        return resolve();
                    }

                    res.end('other partition');
                };
            }),
            first = start(prepared.run, 'old', 0);

        await firstRequest;
        await start(prepared.run, 'fresh', 1);
        firstResponse.end('first partition');
        await first;

        expect(prepared.errors).to.be.empty;
        expect(requests).to.have.lengthOf(2);
        expectFreshRequest(requests[1]);
        expect(prepared.run.state.items[0].request.url.toString()).to.equal(httpServer.url + '/original');
    });
});
