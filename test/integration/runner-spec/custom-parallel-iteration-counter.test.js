var expect = require('chai').expect,
    Collection = require('postman-collection').Collection,
    VariableScope = require('postman-collection').VariableScope,
    Runner = require('../../../index').Runner,
    IS_NODE = typeof window === 'undefined',
    server = IS_NODE && require('../../fixtures/servers/_servers');

(IS_NODE ? describe : describe.skip)('custom parallel iteration counter', function () {
    this.timeout(10 * 1000);

    var httpServer,
        activeRun;

    before(function (done) {
        httpServer = server.createHTTPServer();
        httpServer.on('/counter', function (req, res) { res.end('ok'); });
        httpServer.listen(0, done);
    });

    after(function (done) { httpServer.destroy(done); });
    afterEach(function () { activeRun && activeRun.host && activeRun.host.dispose(); });

    function item (name, extraScript) {
        return {
            id: name,
            name: name,
            request: httpServer.url + '/counter',
            event: [{
                listen: 'test',
                script: { exec: 'console.log("counter", pm.info.iteration, pm.info.iterationCount, ' +
                    JSON.stringify(name) + ');\n' + (extraScript || '') }
            }]
        };
    }

    function prepare (items, options) {
        return new Promise(function (resolve, reject) {
            new Runner().run(new Collection({ item: items }), { customParallelIterations: true,
                timeout: { global: 0 }, ...options }, function (err, run) {
                if (err) { return reject(err); }

                var observed = { before: [], after: [], items: [], logs: [], errors: [] };

                activeRun = run;
                run.start({
                    start () { resolve({ run, observed }); },
                    beforeIteration (err, cursor) {
                        err && observed.errors.push(err);
                        observed.before.push(cursor);
                    },
                    iteration (err, cursor) {
                        err && observed.errors.push(err);
                        observed.after.push(cursor);
                    },
                    beforeItem (err, cursor) {
                        err && observed.errors.push(err);
                        observed.items.push(cursor);
                    },
                    console (cursor, level, label, iteration, total, name) {
                        label === 'counter' && observed.logs.push({ cursor, iteration, total, name });
                    },
                    script (err) { err && observed.errors.push(err); },
                    request (err) { err && observed.errors.push(err); }
                });
            });
        });
    }

    function start (run, index) {
        return new Promise(function (resolve, reject) {
            run.startParallelIteration(index, new VariableScope(), function (err) {
                err ? reject(err) : resolve();
            });
        });
    }

    function stop (run, index) {
        return new Promise(function (resolve, reject) {
            run.stopParallelIteration(index, function (err) { err ? reject(err) : resolve(); });
        });
    }

    it('advances scripts and callbacks once per host invocation with finite cursor cycles', async function () {
        var { run, observed } = await prepare([item('first'), item('second')], { iterationCount: 5 });

        await start(run, 0);
        await start(run, 0);
        await start(run, 0);

        expect(observed.errors).to.be.empty;
        expect(observed.logs.filter((entry) => { return entry.name === 'first'; })
            .map((entry) => { return entry.iteration; }))
            .to.eql([0, 1, 2]);
        expect(observed.logs.map((entry) => { return entry.total; })).to.eql([1, 1, 1, 1, 1, 1]);
        expect(observed.logs.map((entry) => { return entry.cursor.iteration; })).to.eql([0, 0, 1, 1, 2, 2]);
        expect(observed.items.map((cursor) => { return cursor.iteration; })).to.eql([0, 0, 1, 1, 2, 2]);
        expect(observed.before.map((cursor) => { return cursor.iteration; })).to.eql([0, 1, 2]);
        expect(observed.after.map((cursor) => { return cursor.iteration; })).to.eql([0, 1, 2]);
        expect(observed.before.map((cursor) => { return cursor.bof; })).to.eql([true, false, false]);
        expect(observed.after.every((cursor) => { return cursor.eof; })).to.be.true;
        expect(run.partitionManager.partitions[0].cursor.cycles).to.equal(1);
        expect(run.partitionManager.partitions[0].cursor.iteration).to.equal(0);
    });

    it('keeps partition counters independent and resets a stopped partition', async function () {
        var { run, observed } = await prepare([item('first')]);

        await start(run, 0);
        await start(run, 1);
        await start(run, 0);
        await stop(run, 0);
        await start(run, 0);
        await start(run, 1);

        expect(observed.errors).to.be.empty;
        expect(observed.logs.map((entry) => { return [entry.cursor.partitionIndex, entry.iteration]; }))
            .to.eql([[0, 0], [1, 0], [0, 1], [0, 0], [1, 1]]);
    });

    it('preserves the logical iteration when setNextRequest returns to the first item', async function () {
        var { run, observed } = await prepare([
            item('first', `
                var visits = pm.variables.get('visits') || 0;
                pm.variables.set('visits', visits + 1);
                pm.execution.setNextRequest(visits === 0 ? 'first' : 'last');
            `),
            item('skipped'),
            item('last')
        ]);

        await start(run, 0);
        await start(run, 0);
        await start(run, 0);

        expect(observed.errors).to.be.empty;
        expect(observed.logs.map((entry) => { return entry.name; }))
            .to.eql(['first', 'first', 'last', 'first', 'first', 'last', 'first', 'first', 'last']);
        expect(observed.logs.map((entry) => { return entry.iteration; })).to.eql([0, 0, 0, 1, 1, 1, 2, 2, 2]);
        expect(observed.before.map((cursor) => { return cursor.iteration; })).to.eql([0, 1, 2]);
        expect(observed.after.map((cursor) => { return cursor.iteration; })).to.eql([0, 1, 2]);
    });

    it('lets nested request scripts inherit the calling partition iteration', async function () {
        var { run, observed } = await prepare([
            item('main', 'await pm.execution.runRequest("nested");')
        ], {
            script: {
                requestResolver (id, context, callback) { callback(null, { item: item('nested') }); }
            }
        });

        await start(run, 0);
        await start(run, 0);
        await start(run, 0);

        expect(observed.errors).to.be.empty;
        expect(observed.logs.filter((entry) => { return entry.name === 'nested'; })
            .map((entry) => { return entry.iteration; }))
            .to.eql([0, 1, 2]);
        expect(observed.logs.map((entry) => { return entry.cursor.iteration; })).to.eql([0, 0, 1, 1, 2, 2]);
    });

    it('preserves runtime-managed parallel iteration numbers and totals', function (done) {
        new Runner().run(new Collection({ item: [item('first')] }), {
            maxConcurrency: 2,
            iterationCount: 3,
            timeout: { global: 0 }
        }, function (err, run) {
            if (err) { return done(err); }

            var iterations = [],
                totals = [];

            activeRun = run;
            run.start({
                console (cursor, level, label, iteration, total) {
                    iterations.push(iteration);
                    totals.push(total);
                },
                done (err) {
                    expect(iterations.sort()).to.eql([0, 1, 2]);
                    expect(totals).to.eql([3, 3, 3]);
                    done(err);
                }
            });
        });
    });
});
