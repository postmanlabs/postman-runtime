var _ = require('lodash'),
    expect = require('chai').expect,
    Collection = require('postman-collection').Collection,
    Runner = require('../../../index.js').Runner,
    IS_NODE = typeof window === 'undefined',
    server = IS_NODE && require('../../fixtures/servers/_servers');

(IS_NODE ? describe : describe.skip)('custom parallel partition variable reset', function () {
    var httpServer;

    before(function (done) {
        httpServer = server.createHTTPServer();
        httpServer.on('/request', function (req, res) { res.end('ok'); });
        httpServer.listen(0, done);
    });

    after(function (done) {
        httpServer.destroy(done);
    });

    it('preserves local mutations within a partition and restores initial variables after reuse', function (done) {
        var observations = [],
            callbacks = {},
            run,
            collection = new Collection({
                event: [{
                    listen: 'test',
                    script: { exec: [
                        'console.log("marker", pm.variables.get("marker"));',
                        'pm.variables.set("marker", "changed");'
                    ] }
                }],
                item: [{ request: httpServer.url + '/request' }, { request: httpServer.url + '/request' }]
            });

        _.forEach(Object.keys(Runner.Run.triggers), function (name) { callbacks[name] = _.noop; });

        new Runner({}).run(collection, {
            customParallelIterations: true,
            localVariables: { values: [{ key: 'marker', value: 'initial' }] },
            timeout: { global: 0 }
        }, function (err, runInstance) {
            if (err) { return done(err); }

            run = runInstance;
            callbacks.console = function (cursor, level, message, value) {
                if (message === 'marker') { observations.push(value); }
            };
            callbacks.start = function () {
                run.startParallelIteration(0, null, function (err) {
                    if (err) { return done(err); }

                    run.stopParallelIteration(0, function () {
                        run.startParallelIteration(0, null, function (err) {
                            if (err) { return done(err); }

                            run.abort(_.noop);
                        });
                    });
                });
            };
            callbacks.done = function (err) {
                run.host.dispose();
                expect(observations).to.eql(['initial', 'changed', 'initial', 'changed']);
                done(err);
            };
            run.start(callbacks);
        });
    });
});
