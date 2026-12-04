var sinon = require('sinon').createSandbox(),
    expect = require('chai').expect,
    VariableScope = require('postman-collection').VariableScope,
    Item = require('postman-collection').Item,
    PartitionManager = require('../../lib/runner/partition-manager'),
    parallel = require('../../lib/runner/extensions/parallel.command').process.parallel;

describe('custom parallel partition reuse', function () {
    var run, manager, partition;

    beforeEach(function () {
        run = {
            options: { customParallelIterations: true, iterationCount: 1 },
            state: {
                items: [new Item({ request: 'http://localhost/request' })],
                data: [{}],
                _variables: new VariableScope({ values: [{ key: 'baseline', value: 'initial' }] })
            },
            queue: sinon.stub()
        };
        manager = new PartitionManager(run);
        manager.spawn();
        manager.createPartitions();
        partition = manager.createSinglePartition(0);
    });

    afterEach(function () {
        sinon.restore();
    });

    it('restores every variable scope and cookie jar when a partition is stopped', function () {
        var previousVariables = partition.variables;

        // Browsers do not allocate request cookie jars; a stand-in verifies
        // that stopping drops the previous jar on both execution paths.
        partition.cookieJar = {};

        Object.keys(previousVariables).forEach(function (scope) {
            previousVariables[scope].set('stale', 'previous');
        });

        manager.stopSinglePartition(0);

        expect(partition.generation).to.equal(1);
        expect(partition.stopped).to.be.true;
        expect(partition.variables).to.not.equal(previousVariables);
        Object.keys(partition.variables).forEach(function (scope) {
            expect(partition.variables[scope].get('stale')).to.be.undefined;
        });
        expect(partition.variables._variables.get('baseline')).to.equal('initial');
        expect(partition.cookieJar).to.be.null;
    });

    it('tags a restarted execution with its new generation', function (done) {
        manager.stopSinglePartition(0);
        sinon.stub(manager, '_processPartition').callsArgWith(1, null);

        manager.runSinglePartition(0, null, function (err) {
            expect(err).to.be.null;
            expect(partition.stopped).to.be.false;
            expect(run.queue.firstCall.args[1].coords.partitionGeneration).to.equal(1);
            done();
        });
    });

    it('rejects old scheduled work after stop and allows the partition to restart', function (done) {
        manager.stopSinglePartition(0);
        var instruction = partition.schedule('parallel', {
            coords: { partitionIndex: 0, partitionGeneration: 0 }
        }, []);

        sinon.stub(manager, '_processPartition').callsArgWith(1, null);

        expect(instruction.done).to.be.a('function');
        expect(partition.hasInstructions()).to.be.false;
        manager.runSinglePartition(0, null, function (err) {
            expect(err).to.be.null;
            expect(manager._processPartition.calledOnce).to.be.true;
            expect(partition.stopped).to.be.false;
            expect(run.queue.firstCall.args[1].coords.partitionGeneration).to.equal(1);
            done();
        });
    });

    it('rejects old scheduled work after reuse so the next loop can still start', function (done) {
        manager.stopSinglePartition(0);
        sinon.stub(manager, '_processPartition').callsArgWith(1, null);

        manager.runSinglePartition(0, null, function () {
            expect(partition.stopped).to.be.false;
            partition.schedule('parallel', { coords: { partitionIndex: 0, partitionGeneration: 0 } }, []);
            expect(partition.hasInstructions()).to.be.false;

            manager.runSinglePartition(0, null, function (err) {
                expect(err).to.be.null;
                expect(manager._processPartition.calledTwice).to.be.true;
                expect(run.queue.calledTwice).to.be.true;
                done();
            });
        });
    });

    it('preserves variable scopes and generations when a managed partition is stopped', function () {
        var variables = partition.variables;

        run.options.customParallelIterations = false;
        variables._variables.set('marker', 'preserved');
        manager.stopSinglePartition(0);

        expect(partition.variables).to.equal(variables);
        expect(partition.variables._variables.get('marker')).to.equal('preserved');
        expect(partition.generation).to.equal(0);
        expect(partition.stopped).to.be.false;
    });

    it('ignores writes while stopped and writes from a previous generation after restart', function (done) {
        var result = { _variables: new VariableScope({ values: [{ key: 'stale', value: 'previous' }] }) };

        manager.stopSinglePartition(0);
        manager.updatePartitionVariables(0, result, 0);
        expect(partition.variables._variables.get('stale')).to.be.undefined;

        sinon.stub(manager, '_processPartition').callsArgWith(1, null);
        manager.runSinglePartition(0, null, function () {
            manager.updatePartitionVariables(0, result, 0);
            expect(partition.variables._variables.get('stale')).to.be.undefined;
            manager.updatePartitionVariables(0, {
                _variables: new VariableScope({ values: [{ key: 'fresh', value: 'current' }] })
            }, 1);
            expect(partition.variables._variables.get('fresh')).to.equal('current');
            done();
        });
    });

    it('keeps variable writes without a generation compatible with managed partitions', function () {
        manager.updatePartitionVariables(0, {
            _variables: new VariableScope({ values: [{ key: 'value', value: 'current' }] })
        });
        expect(partition.variables._variables.get('value')).to.equal('current');
        expect(function () { manager.updatePartitionVariables(99, {}); }).to.not.throw();
    });

    it('does not consume a new generation queue when an old instruction completes', function () {
        var finishInstruction,
            done = sinon.spy();

        sinon.stub(partition, 'nextInstruction').returns({
            execute (callback) { finishInstruction = callback; }
        });

        manager._processPartition(partition, done);
        manager.stopSinglePartition(0);
        partition.stopped = false;
        finishInstruction(null);

        expect(partition.nextInstruction.calledOnce).to.be.true;
        expect(done.calledOnce).to.be.true;
    });

    it('skips follow-up instructions queued by an old execution after stop cleared the pool', function () {
        var stale = {
                payload: { coords: { partitionGeneration: 0 } },
                execute: sinon.spy()
            },
            current = {
                payload: { coords: { partitionGeneration: 1 } },
                execute: sinon.stub().callsArgWith(0, null)
            },
            done = sinon.spy();

        partition.generation = 1;
        sinon.stub(partition, 'nextInstruction')
            .onFirstCall()
            .returns(stale)
            .onSecondCall()
            .returns(current)
            .onThirdCall()
            .returns(null);

        manager._processPartition(partition, done);

        expect(stale.execute.called).to.be.false;
        expect(current.execute.calledOnce).to.be.true;
        expect(done.calledOnce).to.be.true;
    });

    describe('run-level controls after partition stop', function () {
        ['stopped', 'reused'].forEach(function (state) {
            ['abort', 'pause'].forEach(function (action) {
                it('handles ' + action + ' for a ' + state + ' processor before dropping its work', function (done) {
                    var userCallback = sinon.spy(function () {
                        // Complete the pause instruction as a subsequent resume would.
                        action === 'pause' && run.__resume();
                    });

                    run.partitionManager = manager;
                    run.pool = { clear: sinon.spy() };
                    run.triggers = sinon.spy();
                    run.triggers.abort = sinon.spy();
                    run.triggers.pause = sinon.spy();
                    run.state.cursor = { current: sinon.stub().returns({}) };
                    manager.stopSinglePartition(0);
                    if (state === 'reused') {
                        partition.stopped = false;
                        partition.schedule('parallel', {
                            coords: { ...partition.cursor.current(), partitionGeneration: partition.generation }
                        });
                    }

                    sinon.spy(partition, 'nextInstruction');
                    manager.priorityPartition.schedule(action, { summarise: true }, [userCallback]);
                    manager._processPartition(partition, function (err) {
                        if (err) { return done(err); }

                        try {
                            expect(userCallback.calledOnce).to.be.true;
                            expect(run.triggers[action].calledOnce).to.be.true;
                            expect(manager.priorityPartition.hasInstructions()).to.be.false;
                            expect(partition.nextInstruction.called).to.be.false;
                            if (state === 'reused' && action === 'pause') {
                                expect(partition.hasInstructions()).to.be.true;
                            }
                            done();
                        }
                        catch (error) { done(error); }
                    }, 0);
                });
            });
        });
    });

    describe('parallel command completion', function () {
        var context, payload;

        beforeEach(function () {
            context = {
                partitionManager: manager,
                state: run.state,
                options: run.options,
                triggers: { iteration: sinon.spy(), beforeIteration: sinon.spy() },
                queue: sinon.stub(),
                queueDelay: function (fn, options, next) { fn.call(this); next(); }
            };
            payload = {
                coords: { ...partition.cursor.current(), partitionGeneration: 0 },
                static: true,
                start: true
            };
        });

        it('does not seek or queue follow-up work from a stopped generation', function () {
            parallel.call(context, payload, sinon.spy());
            expect(context.queue.firstCall.args[1].coords.partitionGeneration).to.equal(0);
            sinon.spy(partition.cursor, 'seek');
            manager.stopSinglePartition(0);
            partition.stopped = false;
            context.queue.firstCall.args[2].call(context, null, []);

            expect(partition.cursor.seek.called).to.be.false;
            expect(context.queue.calledOnce).to.be.true;
        });

        it('does not queue an item after an old generation delay completes', function () {
            var finishDelay;

            context.queueDelay = function (fn, options, next) {
                finishDelay = fn;
                next();
            };
            parallel.call(context, payload, sinon.spy());
            manager.stopSinglePartition(0);
            partition.stopped = false;
            finishDelay.call(context);

            expect(context.queue.called).to.be.false;
        });

        it('ignores a parallel command that belongs to the previous generation', function () {
            var next = sinon.spy();

            manager.stopSinglePartition(0);
            partition.stopped = false;
            parallel.call(context, payload, next);

            expect(context.queue.called).to.be.false;
            expect(next.calledOnce).to.be.true;
        });
    });
});
