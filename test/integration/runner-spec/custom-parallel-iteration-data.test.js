var _ = require('lodash'),
    sinon = require('sinon').createSandbox(),
    expect = require('chai').expect,
    Collection = require('postman-collection').Collection,
    VariableScope = require('postman-collection').VariableScope,
    Runner = require('../../../index.js').Runner,
    IS_NODE = typeof window === 'undefined',
    server = IS_NODE && require('../../fixtures/servers/_servers');

(IS_NODE ? describe : describe.skip)('custom parallel iteration data', function () {
    this.timeout(10 * 1000);

    var httpServer;

    before(function (done) {
        httpServer = server.createHTTPServer();
        httpServer.on('/row', function (req, res) {
            res.writeHead(200, { 'content-type': 'text/plain' });
            res.end('ok');
        });
        httpServer.listen(0, done);
    });

    after(function (done) {
        httpServer.destroy(done);
    });

    afterEach(function () {
        sinon.restore();
    });

    function collection (script) {
        return new Collection({
            item: [{
                id: 'main-item',
                request: httpServer.url + '/row',
                event: [{ listen: 'test', script: { exec: script } }]
            }]
        });
    }

    /**
     * Runs explicit waves of parallel iterations using the existing host API.
     *
     * @param {Object} options - The wave, script and nested script definitions
     * @param {Function} done - Receives the error and trigger spies
     */
    function runRows (options, done) {
        var spies = {},
            waveIndex = 0,
            pending,
            run;

        _.forEach(_.keys(Runner.Run.triggers), function (name) {
            spies[name] = sinon.spy();
        });

        function nextWave () {
            var wave = options.waves[waveIndex++];

            if (!wave) {
                return run.abort(_.noop);
            }

            pending = wave.length;
            wave.forEach(function (start) {
                run.startParallelIteration(start.index, start.row, function (err) {
                    if (err) { return done(err); }
                    --pending === 0 && nextWave();
                });
            });
        }

        new Runner({}).run(collection(options.script), {
            customParallelIterations: true,
            // Disable the global timer: this host ends the run after the last wave.
            timeout: { global: 0 },
            script: {
                requestResolver (_id, _context, callback) {
                    callback(null, { item: {
                        id: 'nested-item',
                        request: httpServer.url + '/row',
                        event: [{ listen: 'test', script: { exec: options.nestedScript || '' } }]
                    } });
                }
            }
        }, function (err, runInstance) {
            if (err) { return done(err); }

            run = runInstance;
            spies.start = sinon.spy(nextWave);
            spies.done = sinon.spy(function (err) {
                run.host.dispose();
                done(err, spies);
            });
            run.start(spies);
        });
    }

    function rowsLogged (spies, label) {
        return spies.console.args.filter(function (args) {
            return args[2] === label;
        }).map(function (args) {
            return args[3];
        });
    }

    function expectSuccessfulScripts (spies, assertions) {
        var results = _.flatMap(spies.assertion.args, '[1]');

        expect(spies.exception.callCount).to.equal(0);
        expect(results).to.have.lengthOf(assertions);
        expect(results.every(function (result) { return result.passed; })).to.be.true;
    }

    it('exposes exact values from plain rows and VariableScopes independently per partition', function (done) {
        runRows({
            waves: [[
                { index: 0, row: new VariableScope({ values: [
                    { key: 'key', value: 'first' }, { key: 'enabled', value: false }
                ] }) },
                { index: 1, row: { key: 'second', enabled: true } }
            ]],
            script: `
                console.log('row', pm.iterationData.toObject());
                pm.test('row is available through variable resolution', function () {
                    pm.expect(pm.variables.get('key')).to.equal(pm.iterationData.get('key'));
                });
            `
        }, function (err, spies) {
            if (err) { return done(err); }

            expect(_.sortBy(rowsLogged(spies, 'row'), 'key')).to.eql([
                { key: 'first', enabled: false }, { key: 'second', enabled: true }
            ]);
            expect(spies.request.callCount).to.equal(2);
            expectSuccessfulScripts(spies, 2);
            done();
        });
    });

    it('keeps disabled scope variables out of iteration data and variable resolution', function (done) {
        runRows({
            waves: [[{ index: 0, row: new VariableScope({ values: [
                { key: 'enabled', value: false },
                { key: 'hidden', value: 'disabled value', disabled: true }
            ] }) }]],
            script: `
                console.log('row', pm.iterationData.toObject());
                pm.test('disabled variables stay unavailable and enabled values are preserved', function () {
                    pm.expect(pm.iterationData.has('hidden')).to.be.false;
                    pm.expect(pm.iterationData.get('hidden')).to.be.undefined;
                    pm.expect(pm.variables.get('hidden')).to.be.undefined;
                    pm.expect(pm.iterationData.get('enabled')).to.equal(false);
                    pm.expect(pm.variables.get('enabled')).to.equal(false);
                });
            `
        }, function (err, spies) {
            if (err) { return done(err); }

            expect(rowsLogged(spies, 'row')).to.eql([{ enabled: false }]);
            expectSuccessfulScripts(spies, 1);
            done();
        });
    });

    it('refreshes the row every loop and clears it when the next start omits data', function (done) {
        runRows({
            waves: [
                [{ index: 0, row: { key: 'first' } }],
                [{ index: 0, row: { key: 'second' } }],
                [{ index: 0 }]
            ],
            script: `
                console.log('row', pm.iterationData.toObject());
                const original = pm.iterationData.get('key');
                pm.variables.set('key', 'local change');
                pm.test('local changes do not mutate iteration data', function () {
                    pm.expect(pm.iterationData.get('key')).to.equal(original);
                });
            `
        }, function (err, spies) {
            if (err) { return done(err); }

            expect(rowsLogged(spies, 'row')).to.eql([{ key: 'first' }, { key: 'second' }, {}]);
            expect(spies.request.callCount).to.equal(3);
            expectSuccessfulScripts(spies, 3);
            done();
        });
    });

    it('passes the calling partition row to nested requests without mixing local mutations into it', function (done) {
        runRows({
            waves: [[
                { index: 0, row: new VariableScope({ values: [{ key: 'key', value: 'first' }] }) },
                { index: 1, row: { key: 'second' } }
            ]],
            script: `
                console.log('parent row', pm.iterationData.toObject());
                pm.variables.set('key', 'local change');
                await pm.execution.runRequest('nested-item');
            `,
            nestedScript: `
                console.log('nested row', pm.iterationData.toObject());
                pm.test('iteration data differs from local mutation', function () {
                    pm.expect(pm.iterationData.get('key')).to.not.equal('local change');
                    pm.expect(pm.variables.get('key')).to.equal('local change');
                });
            `
        }, function (err, spies) {
            if (err) { return done(err); }

            expect(_.sortBy(rowsLogged(spies, 'nested row'), 'key')).to.eql([{ key: 'first' }, { key: 'second' }]);
            expect(spies.request.callCount).to.equal(4);
            expectSuccessfulScripts(spies, 2);
            done();
        });
    });

    it('preserves an empty row through nested requests when no iteration data is supplied', function (done) {
        var spies = {};

        _.forEach(_.keys(Runner.Run.triggers), function (name) {
            spies[name] = sinon.spy();
        });
        new Runner({}).run(collection('await pm.execution.runRequest("nested-item");'), {
            data: [],
            iterationCount: 1,
            script: {
                requestResolver (id, context, callback) {
                    callback(null, { item: {
                        id: id,
                        request: httpServer.url + '/row',
                        event: [{ listen: 'test', script: { exec: `
                            console.log('row', pm.iterationData.toObject());
                            pm.test('nested request has an empty iteration row', function () {
                                pm.expect(pm.iterationData.toObject()).to.deep.equal({});
                            });
                            ${id === 'nested-item' ? 'await pm.execution.runRequest("leaf-item");' : ''}
                        ` } }]
                    } });
                }
            }
        }, function (err, run) {
            if (err) { return done(err); }

            spies.done = sinon.spy(function (err) {
                run.host.dispose();
                if (err) { return done(err); }

                expect(rowsLogged(spies, 'row')).to.eql([{}, {}]);
                expect(spies.request.callCount).to.equal(3);
                expectSuccessfulScripts(spies, 2);
                done();
            });
            run.start(spies);
        });
    });

    it('preserves dataset rows in runtime-managed parallel runs', function (done) {
        var spies = {};

        _.forEach(_.keys(Runner.Run.triggers), function (name) {
            spies[name] = sinon.spy();
        });
        new Runner({}).run(collection(`
            console.log('row', pm.iterationData.toObject());
            pm.test('total iterations remains finite', function () {
                pm.expect(pm.info.iterationCount).to.equal(2);
            });
        `), {
            maxConcurrency: 2,
            iterationCount: 2,
            data: [{ key: 'first' }, { key: 'second' }]
        }, function (err, run) {
            if (err) { return done(err); }

            spies.done = sinon.spy(function (err) {
                if (err) { return done(err); }

                expect(_.sortBy(rowsLogged(spies, 'row'), 'key')).to.eql([{ key: 'first' }, { key: 'second' }]);
                expectSuccessfulScripts(spies, 2);
                done();
            });
            run.start(spies);
        });
    });
});
