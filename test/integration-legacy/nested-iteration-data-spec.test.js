var expect = require('chai').expect,
    runtime = require('../../index'),
    sdk = require('postman-collection');

describe('Nested request iteration data', function () {
    [
        { name: 'an empty dataset', data: [], count: 1, expected: [{}] },
        { name: 'each dataset row', data: [{ n: 0 }, { n: 1 }], count: 2, expected: [{ n: 0 }, { n: 1 }] }
    ].forEach(function (spec) {
        it('should pass ' + spec.name + ' to nested requests', function (done) {
            var rows = [],
                errors = [],
                collection = new sdk.Collection({ item: [{
                    request: 'http://unused.invalid/',
                    event: [{ listen: 'prerequest', script: { exec: [
                        'await pm.execution.runRequest("nested-item");',
                        'pm.execution.skipRequest();'
                    ] } }]
                }] });

            new runtime.Runner().run(collection, {
                data: spec.data,
                iterationCount: spec.count,
                script: {
                    requestResolver (id, context, callback) {
                        callback(null, { item: {
                            id: id,
                            request: 'http://unused.invalid/',
                            event: [{ listen: 'prerequest', script: { exec: [
                                'console.log("nested row", pm.iterationData.toObject());',
                                'pm.execution.skipRequest();'
                            ] } }]
                        } });
                    }
                }
            }, function (err, run) {
                if (err) { return done(err); }

                run.start({
                    console (cursor, level, label, row) {
                        label === 'nested row' && rows.push(row);
                    },
                    script (err) { err && errors.push(err); },
                    exception (cursor, err) { errors.push(err); },
                    done (err) {
                        run.host.dispose();
                        if (err) { return done(err); }

                        expect(errors).to.be.empty;
                        expect(rows).to.eql(spec.expected);
                        done();
                    }
                });
            });
        });
    });
});
