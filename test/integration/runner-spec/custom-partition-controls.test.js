var expect = require('chai').expect,
    Collection = require('postman-collection').Collection,
    Runner = require('../../../index.js').Runner,
    IS_NODE = typeof window === 'undefined',
    server = IS_NODE && require('../../fixtures/servers/_servers');

(IS_NODE ? describe : describe.skip)('run-level controls after stopping a custom partition', function () {
    this.timeout(10 * 1000);

    var httpServer,
        activeRun,
        onRequest,
        pendingResponse;

    before(function (done) {
        httpServer = server.createHTTPServer();
        httpServer.on('/request', function (req, res) {
            pendingResponse = res;
            onRequest();
        });
        httpServer.listen(0, done);
    });

    after(function (done) { httpServer.destroy(done); });
    afterEach(function () {
        pendingResponse && !pendingResponse.writableEnded && pendingResponse.end();
        activeRun && activeRun.host.dispose();
    });

    function prepare () {
        return new Promise(function (resolve, reject) {
            new Runner().run(new Collection({ item: [{ request: httpServer.url + '/request' }] }), {
                customParallelIterations: true,
                timeout: { global: 0 }
            }, function (err, run) {
                if (err) { return reject(err); }

                var observed = { abort: 0, pause: 0, resume: 0, done: 0, partition: 0, errors: [] };

                activeRun = run;
                run.start({
                    start () { resolve({ run, observed }); },
                    abort () { observed.abort++; },
                    pause () { observed.pause++; },
                    resume () { observed.resume++; },
                    done () { observed.done++; },
                    request (err) { err && observed.errors.push(err); }
                });
            });
        });
    }

    function start (run, observed) {
        return new Promise(function (resolve, reject) {
            run.startParallelIteration(0, null, function (err) {
                observed.partition++;
                err ? reject(err) : resolve();
            });
        });
    }

    function stop (run) {
        return new Promise(function (resolve, reject) {
            run.stopParallelIteration(0, function (err) { err ? reject(err) : resolve(); });
        });
    }

    it('processes abort and its callback after the last stopped request settles', async function () {
        var { run, observed } = await prepare(),
            receivedRequest = new Promise(function (resolve) { onRequest = resolve; }),
            iteration = start(run, observed),
            abortCallbacks = 0,
            aborted;

        await receivedRequest;
        await stop(run);
        aborted = new Promise(function (resolve, reject) {
            run.abort(function (err) {
                abortCallbacks++;
                err ? reject(err) : resolve();
            });
        });
        pendingResponse.end('stopped request completed');
        await Promise.all([iteration, aborted]);

        expect(observed.errors).to.be.empty;
        expect(run.aborted).to.be.true;
        expect(abortCallbacks).to.equal(1);
        expect(observed).to.include({ abort: 1, done: 1, partition: 1 });
        expect(run.partitionManager.priorityPartition.hasInstructions()).to.be.false;
    });

    it('processes pause and resume once without restarting stopped partition work', async function () {
        var { run, observed } = await prepare(),
            receivedRequest = new Promise(function (resolve) { onRequest = resolve; }),
            iteration = start(run, observed),
            pauseCallbacks = 0,
            resumeCallbacks = 0,
            paused,
            resumed;

        await receivedRequest;
        await stop(run);
        paused = new Promise(function (resolve, reject) {
            run.pause(function (err) {
                pauseCallbacks++;
                err ? reject(err) : resolve();
            });
        });
        pendingResponse.end('stopped request completed');
        await paused;

        expect(run.paused).to.be.true;
        expect(observed).to.include({ pause: 1, partition: 0 });
        resumed = new Promise(function (resolve, reject) {
            run.resume(function (err) {
                resumeCallbacks++;
                err ? reject(err) : resolve();
            });
        });
        await Promise.all([iteration, resumed]);

        expect(observed.errors).to.be.empty;
        expect(run.paused).to.be.false;
        expect(pauseCallbacks).to.equal(1);
        expect(resumeCallbacks).to.equal(1);
        expect(observed).to.include({ pause: 1, resume: 1, done: 0, partition: 1 });
        expect(run.partitionManager.partitions[0].stopped).to.be.true;
        expect(run.partitionManager.priorityPartition.hasInstructions()).to.be.false;
    });
});
