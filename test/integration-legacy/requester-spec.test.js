var _ = require('lodash'),
    request = require('postman-request'),
    expect = require('chai').expect,
    runtime = require('../../index'),
    zlib = require('zlib'),
    sdk = require('postman-collection'),
    { KEEP_ALIVE_TIMEOUT } = require('../fixtures/servers/_servers');

describe('Requester', function () {
    describe('Option Redirect', function () {
        // @todo un-skip https://github.com/postmanlabs/httpbin/issues/617
        it.skip('should be able to avoid redirects', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'NewmanSetNextRequest',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        description: '',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            event: [
                                {
                                    listen: 'test',
                                    script: {
                                        type: 'text/javascript',
                                        exec: 'tests[\'worked\'] = responseCode.code === 302;'
                                    }
                                }
                            ],
                            request: {
                                url: 'https://postman-echo.com/redirect-to?url=https://postman-echo.com/get',
                                method: 'GET'
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.have.lengthOf(1);
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.have.lengthOf(1);

                            var result = results[0],
                                scriptResult = results[0];

                            expect(result.error).to.be.undefined;

                            expect(scriptResult).to.deep.nested.include({
                                'result.target': 'test'
                            });
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 302);
                            expect(request).to.be.ok;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        // @todo un-skip https://github.com/postmanlabs/httpbin/issues/617
        it.skip('should follow redirects by default', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'NewmanSetNextRequest',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        description: '',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            event: [
                                {
                                    listen: 'test',
                                    script: {
                                        type: 'text/javascript',
                                        exec: 'tests[\'worked\'] = responseCode.code === 302;'
                                    }
                                }
                            ],
                            request: {
                                url: 'https://postman-echo.com/redirect-to?url=https://postman-echo.com/get',
                                method: 'GET'
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1
                // This is set to true by default, so commented out
                // requester: {
                //     followRedirects: true
                // }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.have.lengthOf(1);
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.have.lengthOf(1);

                            var result = results[0],
                                scriptResult = results[0];

                            expect(result.error).to.be.undefined;

                            expect(scriptResult).to.deep.nested.include({
                                'result.target': 'test'
                            });
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    describe('Empty Request body', function () {
        it('should not send the request body if it is empty in the raw mode', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'raw',
                                    raw: ''
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.be.empty;
                            expect(body.form).to.be.empty;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        it('should not send the request body if it is empty in the urlencoded mode', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'urlencoded',
                                    urlencoded: []
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.be.empty;
                            expect(body.form).to.be.empty;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
        it('should not send the request body if it is empty in the formdata mode', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'formdata',
                                    formdata: []
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.be.empty;
                            expect(body.form).to.be.empty;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    it('should support multiple headers with the same name', function (mochaDone) {
        var errored = false,
            runner = new runtime.Runner(),
            rawCollection = {
                variables: [],
                info: {
                    name: 'TestCollection',
                    _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                    description: '',
                    schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                },
                item: [
                    {
                        id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                        name: 'First Request',
                        request: {
                            url: 'https://postman-echo.com/headers',
                            method: 'GET',
                            header: [
                                {
                                    key: 'xx',
                                    value: 'yy'
                                },
                                {
                                    key: 'xx',
                                    value: 'zz'
                                }
                            ]
                        }
                    }
                ]
            },
            collection = new sdk.Collection(rawCollection),
            testables = {
                iterationsStarted: [],
                iterationsComplete: [],
                itemsStarted: {},
                itemsComplete: {}
            }, // populate during the run, and then perform tests on it, at the end.

            /**
             * Since each callback runs in a separate callstack, this helper function
             * ensures that any errors are forwarded to mocha
             *
             * @param func
             */
            check = function (func) {
                try { func(); }
                catch (e) { errored = true; mochaDone(e); }
            };

        runner.run(collection, {
            iterationCount: 1,
            requester: {
                followRedirects: false
            }
        }, function (err, run) {
            var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

            expect(err).to.be.null;
            run.start({
                start (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;
                        expect(cursor).to.deep.include({
                            position: 0,
                            iteration: 0,
                            length: 1,
                            cycles: 1,
                            eof: false,
                            empty: false,
                            bof: true,
                            cr: false
                        });
                        expect(cursor).to.have.property('ref');

                        // Set this to true, and verify at the end, so that the test will fail even if this
                        // callback is never called.
                        testables.started = true;
                    });
                },
                beforeIteration (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;

                        testables.iterationsStarted.push(cursor.iteration);
                        runStore.iteration = cursor.iteration;
                    });
                },
                iteration (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;
                        expect(cursor).to.have.property('iteration', runStore.iteration);

                        testables.iterationsComplete.push(cursor.iteration);
                    });
                },
                beforeItem (err, cursor, item) {
                    check(function () {
                        expect(err).to.be.null;

                        testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                        testables.itemsStarted[cursor.iteration].push(item);
                        runStore.position = cursor.position;
                        runStore.ref = cursor.ref;
                    });
                },
                item (err, cursor, item) {
                    check(function () {
                        expect(err).to.be.null;
                        expect(cursor).to.deep.include({
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                        testables.itemsComplete[cursor.iteration].push(item);
                    });
                },
                beforePrerequest (err, cursor, events) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        expect(events).to.be.empty;
                    });
                },
                prerequest (err, cursor, results) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        // This collection has no pre-request scripts
                        expect(results).to.be.empty;
                    });
                },
                beforeTest (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });
                    });
                },
                test (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });
                    });
                },
                beforeRequest (err, cursor, request) {
                    check(function () {
                        expect(err).to.be.null;

                        expect(request.headers.count()).to.equal(2);

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });
                    });
                },
                request (err, cursor, response, request) {
                    check(function () {
                        expect(err).to.be.null;

                        expect(request.url.toString()).to.be.ok;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        var body = response.json();

                        expect(body).to.nested.include({
                            'headers.xx': 'yy, zz'
                        });
                        expect(response).to.have.property('code', 200);
                        expect(request).to.be.ok;
                    });
                },
                done (err) {
                    check(function () {
                        expect(err).to.be.null;
                        !errored && mochaDone();
                    });
                }
            });
        });
    });

    it('should upload multiple formdata parameters with the same name', function (mochaDone) {
        var errored = false,
            runner = new runtime.Runner(),
            rawCollection = {
                variables: [],
                info: {
                    name: 'TestCollection',
                    _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                    description: '',
                    schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                },
                item: [
                    {
                        id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                        name: 'First Request',
                        request: {
                            url: 'https://postman-echo.com/post',
                            method: 'POST',
                            body: {
                                mode: 'formdata',
                                formdata: [
                                    {
                                        key: 'xx',
                                        value: 'yy'
                                    },
                                    {
                                        key: 'xx',
                                        value: 'zz'
                                    }
                                ]
                            }
                        }
                    }
                ]
            },
            collection = new sdk.Collection(rawCollection),
            testables = {
                iterationsStarted: [],
                iterationsComplete: [],
                itemsStarted: {},
                itemsComplete: {}
            }, // populate during the run, and then perform tests on it, at the end.

            /**
             * Since each callback runs in a separate callstack, this helper function
             * ensures that any errors are forwarded to mocha
             *
             * @param func
             */
            check = function (func) {
                try { func(); }
                catch (e) { errored = true; mochaDone(e); }
            };

        runner.run(collection, {
            iterationCount: 1,
            requester: {
                followRedirects: false
            }
        }, function (err, run) {
            var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

            expect(err).to.be.null;
            run.start({
                start (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;
                        expect(cursor).to.deep.include({
                            position: 0,
                            iteration: 0,
                            length: 1,
                            cycles: 1,
                            eof: false,
                            empty: false,
                            bof: true,
                            cr: false
                        });
                        expect(cursor).to.have.property('ref');

                        // Set this to true, and verify at the end, so that the test will fail even if this
                        // callback is never called.
                        testables.started = true;
                    });
                },
                beforeIteration (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;

                        testables.iterationsStarted.push(cursor.iteration);
                        runStore.iteration = cursor.iteration;
                    });
                },
                iteration (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;
                        expect(cursor).to.have.property('iteration', runStore.iteration);

                        testables.iterationsComplete.push(cursor.iteration);
                    });
                },
                beforeItem (err, cursor, item) {
                    check(function () {
                        expect(err).to.be.null;

                        testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                        testables.itemsStarted[cursor.iteration].push(item);
                        runStore.position = cursor.position;
                        runStore.ref = cursor.ref;
                    });
                },
                item (err, cursor, item) {
                    check(function () {
                        expect(err).to.be.null;
                        expect(cursor).to.deep.include({
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                        testables.itemsComplete[cursor.iteration].push(item);
                    });
                },
                beforePrerequest (err, cursor, events) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        expect(events).to.be.empty;
                    });
                },
                prerequest (err, cursor, results) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        // This collection has no pre-request scripts
                        expect(results).to.be.empty;
                    });
                },
                beforeTest (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });
                    });
                },
                test (err, cursor) {
                    check(function () {
                        expect(err).to.be.null;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });
                    });
                },
                beforeRequest (err, cursor, request) {
                    check(function () {
                        expect(err).to.be.null;

                        expect(request.headers.count()).to.equal(0);

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });
                    });
                },
                request (err, cursor, response, request) {
                    check(function () {
                        expect(err).to.be.null;

                        expect(request.url.toString()).to.be.ok;

                        // Sanity
                        expect(cursor).to.deep.include({
                            iteration: runStore.iteration,
                            position: runStore.position,
                            ref: runStore.ref
                        });

                        var body = response.json();

                        expect(body).to.deep.nested.include({
                            'form.xx': ['yy', 'zz']
                        });
                        expect(response).to.have.property('code', 200);
                        expect(request).to.be.ok;
                    });
                },
                done (err) {
                    check(function () {
                        expect(err).to.be.null;
                        !errored && mochaDone();
                    });
                }
            });
        });
    });

    describe('File Handling', function () {
        it('should upload a file if a file resolver is provided', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                fakeFileResolver = {
                    stat (src, cb) {
                        cb(null, { isFile: function () { return true; }, mode: 33188 });
                    },
                    createReadStream () {
                        return 'fake-file-content';
                    }
                },
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'formdata',
                                    formdata: [
                                        {
                                            key: 'myfile',
                                            type: 'file',
                                            src: '/some/path'
                                        }
                                    ]
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                },
                fileResolver: fakeFileResolver
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.be.empty;
                            expect(body.form).to.be.eql({ myfile: 'fake-file-content' });
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        it('should not upload a file if no file resolver is provided', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'formdata',
                                    formdata: [
                                        {
                                            key: 'myfile',
                                            type: 'file',
                                            src: '/some/path'
                                        }
                                    ]
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    console (cursor, level, message) {
                        check(function () {
                            // Sanity
                            expect(cursor.iteration).to.eql(runStore.iteration);
                            expect(cursor.position).to.eql(runStore.position);
                            expect(cursor.ref).to.eql(runStore.ref);

                            expect(level).to.equal('warn');
                            // eslint-disable-next-line @stylistic/js/max-len
                            expect(message).to.equal('Form param `myfile`, file load error: file resolver not supported');
                        });
                    },
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.be.empty;
                            expect(body.form).to.be.empty;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        it('should upload multiple files multiple if files are provided', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'formdata',
                                    formdata: [
                                        {
                                            key: 'files',
                                            type: 'file',
                                            src: require('path').join(__dirname, 'data', 'one.txt')
                                        },
                                        {
                                            key: 'files',
                                            type: 'file',
                                            src: require('path').join(__dirname, 'data', 'two.txt')
                                        }
                                    ]
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                },
                fileResolver: require('fs')
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    console () {
                        check(function () {
                            throw new Error('Console should not be called!');
                        });
                    },
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.include.keys(['one.txt', 'two.txt']);
                            expect(body.form).to.be.empty;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        it('should upload a mixture of file and string formdata parameters', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'formdata',
                                    formdata: [
                                        {
                                            key: 'files',
                                            type: 'file',
                                            src: require('path').join(__dirname, 'data', 'one.txt')
                                        },
                                        {
                                            key: 'myParam',
                                            value: 'myValue'
                                        }
                                    ]
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                },
                fileResolver: require('fs')
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    console () {
                        check(function () {
                            throw new Error('Console should not be called!');
                        });
                    },
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.have.property('one.txt');
                            expect(body.form).to.have.property('myParam', 'myValue');
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        it('should upload a binary data file', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                path = require('path'),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'formdata',
                                    formdata: [
                                        {
                                            key: 'file',
                                            type: 'file',
                                            src: path.join(__dirname, 'data', 'binary-file.png')
                                        }
                                    ]
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                },
                fileResolver: require('fs')
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    console () {
                        check(function () {
                            throw new Error('Console should not be called!');
                        });
                    },
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(_.startsWith(body.files['binary-file.png'],
                                'data:application/octet-stream;base64')).to.be.true;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });

        it('should not upload a binary data file if path is absent', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: 'https://postman-echo.com/post',
                                method: 'POST',
                                body: {
                                    mode: 'file',
                                    file: {}
                                }
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                },
                fileResolver: require('fs')
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    console (cursor, level, message) {
                        check(function () {
                            expect(level).to.equal('warn');
                            expect(message).to.equal('Binary file load error: invalid or missing file source');
                        });
                    },
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;

                            var body = response.json();

                            expect(body.args).to.be.empty;
                            expect(body.data).to.be.empty;
                            expect(body.files).to.be.empty;
                            expect(body.form).to.be.empty;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    describe('Path Variables', function () {
        it('should be resolved before sending the request', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'EmptyRawBody',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            request: {
                                url: {
                                    host: [
                                        'postman-echo',
                                        'com'
                                    ],
                                    path: [
                                        'status',
                                        ':code'
                                    ],
                                    variable: [
                                        {
                                            id: 'code',
                                            value: '201'
                                        }
                                    ]
                                },
                                method: 'GET'
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.be.empty;
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                            expect(results).to.be.empty;
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 201);
                            expect(request).to.be.ok;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    describe('Client side SSL', function () {
        var port,
            fs = require('fs'),
            path = require('path');

        beforeEach('Start HTTPS server', function (done) {
            var https = require('https'),
                server = https.createServer({
                    key: fs.readFileSync(path.join(__dirname, 'data', 'server-key.pem')),
                    cert: fs.readFileSync(path.join(__dirname, 'data', 'server-crt.pem')),
                    ca: fs.readFileSync(path.join(__dirname, 'data', 'ca-crt.pem')),
                    requestCert: true,
                    rejectUnauthorized: false
                });

            server.on('request', function (req, res) {
                if (req.client.authorized) {
                    res.writeHead(200, { 'Content-Type': 'text/plain' });
                    res.end('authorized\n');
                }
                else {
                    res.writeHead(401, { 'Content-Type': 'text/plain' });
                    res.end('unauthorized\n');
                }
            });

            server.on('listening', function () {
                port = server.address().port;
                done();
            });

            server.listen(0, 'localhost');
        });

        it('should not send the client certificate if certificate manager is not provided', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'NewmanSetNextRequest',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        description: '',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            event: [
                                {
                                    listen: 'test',
                                    script: {
                                        type: 'text/javascript',
                                        exec: 'tests[\'worked\'] = responseCode.code === 302;'
                                    }
                                }
                            ],
                            request: {
                                url: 'https://localhost:' + port + '/',
                                method: 'GET'
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    followRedirects: false,
                    strictSSL: false
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.have.lengthOf(1);
                        });
                    },
                    test (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 401);
                            expect(response.text()).to.equal('unauthorized\n');
                            expect(request).to.be.ok;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    describe('Cookies', function () {
        it('should be available in the sandbox', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'NewmanSetNextRequest',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        description: '',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            event: [
                                {
                                    listen: 'test',
                                    script: {
                                        type: 'text/javascript',
                                        exec: [
                                            // eslint-disable-next-line @stylistic/js/max-len
                                            'tests[\'Cookie A\'] = postman.getResponseCookie(\'a\') && postman.getResponseCookie(\'a\').value === \'one\';',
                                            // eslint-disable-next-line @stylistic/js/max-len
                                            'tests[\'Cookie b\'] = postman.getResponseCookie(\'b\') && postman.getResponseCookie(\'b\').value === \'two\';'
                                        ]
                                    }
                                }
                            ],
                            request: {
                                url: 'https://postman-echo.com/cookies/set?A=one&b=two',
                                method: 'GET'
                            }
                        }
                    ]
                },
                cookieJar = request.jar(),
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                };

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    cookieJar
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.have.lengthOf(1);
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.have.lengthOf(1);

                            var scriptResult = results[0];

                            expect(scriptResult.error).to.be.undefined;
                            expect(scriptResult).to.deep.nested.include({
                                'result.target': 'test'
                            });

                            // `tests` object is no longer bubbled-up in the results.
                            // expect(scriptResult.result.tests).to.be.ok;
                            // _.forOwn(scriptResult.result.tests, function (result) {
                            //     expect(result).to.be.ok;
                            // });
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(response).to.have.property('code', 200);
                            expect(request).to.be.ok;
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    describe('Sent headers', function () {
        it('should return all sent headers', function (mochaDone) {
            var errored = false,
                runner = new runtime.Runner(),
                rawCollection = {
                    variables: [],
                    info: {
                        name: 'NewmanSetNextRequest',
                        _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                        description: '',
                        schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                    },
                    item: [
                        {
                            id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                            name: 'First Request',
                            event: [
                                {
                                    listen: 'test',
                                    script: {
                                        type: 'text/javascript',
                                        exec: 'tests[\'worked\'] = responseCode.code === 302;'
                                    }
                                }
                            ],
                            request: {
                                url: 'https://postman-echo.com/cookies',
                                method: 'GET'
                            }
                        }
                    ]
                },
                collection = new sdk.Collection(rawCollection),
                testables = {
                    iterationsStarted: [],
                    iterationsComplete: [],
                    itemsStarted: {},
                    itemsComplete: {}
                }, // populate during the run, and then perform tests on it, at the end.

                /**
                 * Since each callback runs in a separate callstack, this helper function
                 * ensures that any errors are forwarded to mocha
                 *
                 * @param func
                 */
                check = function (func) {
                    try { func(); }
                    catch (e) { errored = true; mochaDone(e); }
                },

                cookieJar = request.jar();

            cookieJar.setCookieSync('yo=hello', 'https://postman-echo.com/cookies');

            runner.run(collection, {
                iterationCount: 1,
                requester: {
                    cookieJar
                }
            }, function (err, run) {
                var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                expect(err).to.be.null;
                run.start({
                    start (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: 0,
                                iteration: 0,
                                length: 1,
                                cycles: 1,
                                eof: false,
                                empty: false,
                                bof: true,
                                cr: false
                            });
                            expect(cursor).to.have.property('ref');

                            // Set this to true, and verify at the end, so that the test will fail even if this
                            // callback is never called.
                            testables.started = true;
                        });
                    },
                    beforeIteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.iterationsStarted.push(cursor.iteration);
                            runStore.iteration = cursor.iteration;
                        });
                    },
                    iteration (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.have.property('iteration', runStore.iteration);

                            testables.iterationsComplete.push(cursor.iteration);
                        });
                    },
                    beforeItem (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;

                            testables.itemsStarted[cursor.iteration] = testables.itemsStarted[cursor.iteration] || [];
                            testables.itemsStarted[cursor.iteration].push(item);
                            runStore.position = cursor.position;
                            runStore.ref = cursor.ref;
                        });
                    },
                    item (err, cursor, item) {
                        check(function () {
                            expect(err).to.be.null;
                            expect(cursor).to.deep.include({
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            testables.itemsComplete[cursor.iteration] = testables.itemsComplete[cursor.iteration] || [];
                            testables.itemsComplete[cursor.iteration].push(item);
                        });
                    },
                    beforePrerequest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(events).to.be.empty;
                        });
                    },
                    prerequest (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.be.empty;
                        });
                    },
                    beforeTest (err, cursor, events) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(events).to.have.lengthOf(1);
                        });
                    },
                    test (err, cursor, results) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            // This collection has no pre-request scripts
                            expect(results).to.have.lengthOf(1);

                            var result = results[0],
                                scriptResult = results[0];

                            expect(result.error).to.be.undefined;

                            expect(scriptResult).to.deep.nested.include({
                                'result.target': 'test'
                            });
                        });
                    },
                    beforeRequest (err, cursor) {
                        check(function () {
                            expect(err).to.be.null;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });
                        });
                    },
                    request (err, cursor, response, request) {
                        check(function () {
                            expect(err).to.be.null;

                            expect(request.url.toString()).to.be.ok;

                            // Sanity
                            expect(cursor).to.deep.include({
                                iteration: runStore.iteration,
                                position: runStore.position,
                                ref: runStore.ref
                            });

                            expect(request.headers.one('User-Agent')).to.have.property('key', 'User-Agent');
                            expect(request.headers.one('Accept')).to.deep.include({
                                key: 'Accept',
                                value: '*/*'
                            });
                            expect(request.headers.one('Host')).to.deep.include({
                                key: 'Host',
                                value: 'postman-echo.com'
                            });
                            expect(request.headers.one('Cookie')).to.deep.include({
                                key: 'Cookie',
                                value: 'yo=hello'
                            });
                            expect(request.headers.one('Accept-Encoding')).to.deep.include({
                                key: 'Accept-Encoding',
                                value: 'gzip, deflate, br'
                            });
                        });
                    },
                    done (err) {
                        check(function () {
                            expect(err).to.be.null;
                            !errored && mochaDone();
                        });
                    }
                });
            });
        });
    });

    describe('Encoding', function () {
        describe('Raw Deflate', function () {
            var port,
                fs = require('fs'),
                path = require('path'),
                server;

            before('Start HTTPS server', function (done) {
                var https = require('https');

                server = https.createServer({
                    key: fs.readFileSync(path.join(__dirname, 'data', 'server-key.pem')),
                    cert: fs.readFileSync(path.join(__dirname, 'data', 'server-crt.pem'))
                });

                server.on('request', function (req, res) {
                    res.statusCode = 200;
                    res.setHeader('Content-Type', 'text/plain');
                    res.setHeader('Content-Encoding', 'deflate');
                    // eslint-disable-next-line n/handle-callback-err
                    zlib.deflateRaw('thisisadeflatedresponse', function (err, buffer) {
                        res.end(buffer);
                    });
                });

                server.on('listening', function () {
                    port = server.address().port;
                    done();
                });

                server.listen(0, 'localhost');
            });

            after('Stop HTTPS server', function (done) {
                server.close();
                done();
            });

            it('should handle raw deflate responses', function (mochaDone) {
                var errored = false,
                    runner = new runtime.Runner(),
                    rawCollection = {
                        variables: [],
                        info: {
                            name: 'Raw deflate',
                            _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                            description: '',
                            schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                        },
                        item: [
                            {
                                id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                                name: 'First Request',
                                request: {
                                    url: 'https://localhost:' + port + '/',
                                    method: 'GET'
                                }
                            }
                        ]
                    },
                    collection = new sdk.Collection(rawCollection),
                    testables = {
                        iterationsStarted: [],
                        iterationsComplete: [],
                        itemsStarted: {},
                        itemsComplete: {}
                    }, // populate during the run, and then perform tests on it, at the end.

                    /**
                     * Since each callback runs in a separate callstack, this helper function
                     * ensures that any errors are forwarded to mocha
                     *
                     * @param func
                     */
                    check = function (func) {
                        try { func(); }
                        catch (e) { errored = true; mochaDone(e); }
                    };

                runner.run(collection, {
                    iterationCount: 1,
                    requester: {
                        followRedirects: false,
                        strictSSL: false
                    }
                }, function (err, run) {
                    var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                    expect(err).to.be.null;
                    run.start({
                        start (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.deep.include({
                                    position: 0,
                                    iteration: 0,
                                    length: 1,
                                    cycles: 1,
                                    eof: false,
                                    empty: false,
                                    bof: true,
                                    cr: false
                                });
                                expect(cursor).to.have.property('ref');

                                // Set this to true, and verify at the end, so that the test will fail even if this
                                // callback is never called.
                                testables.started = true;
                            });
                        },
                        beforeIteration (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                testables.iterationsStarted.push(cursor.iteration);
                                runStore.iteration = cursor.iteration;
                            });
                        },
                        iteration (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.have.property('iteration', runStore.iteration);

                                testables.iterationsComplete.push(cursor.iteration);
                            });
                        },
                        beforeItem (err, cursor, item) {
                            check(function () {
                                expect(err).to.be.null;

                                testables.itemsStarted[cursor.iteration] =
                                    testables.itemsStarted[cursor.iteration] || [];
                                testables.itemsStarted[cursor.iteration].push(item);
                                runStore.position = cursor.position;
                                runStore.ref = cursor.ref;
                            });
                        },
                        item (err, cursor, item) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.deep.include({
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                testables.itemsComplete[cursor.iteration] =
                                    testables.itemsComplete[cursor.iteration] || [];
                                testables.itemsComplete[cursor.iteration].push(item);
                            });
                        },
                        beforePrerequest (err, cursor, events) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                expect(events).to.be.empty;
                            });
                        },
                        prerequest (err, cursor, results) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                // This collection has no pre-request scripts
                                expect(results).to.be.empty;
                            });
                        },
                        beforeTest (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        test (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        beforeRequest (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        request (err, cursor, response, request) {
                            check(function () {
                                expect(err).to.be.null;

                                expect(request.url.toString()).to.be.ok;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                expect(response).to.have.property('code', 200);
                                expect(response.text()).to.equal('thisisadeflatedresponse');
                                expect(request).to.be.ok;
                            });
                        },
                        done (err) {
                            check(function () {
                                expect(err).to.be.null;
                                !errored && mochaDone();
                            });
                        }
                    });
                });
            });
        });

        describe('Deflate', function () {
            var port,
                server,
                fs = require('fs'),
                path = require('path');

            before('Start HTTPS server', function (done) {
                var https = require('https');

                server = https.createServer({
                    key: fs.readFileSync(path.join(__dirname, 'data', 'server-key.pem')),
                    cert: fs.readFileSync(path.join(__dirname, 'data', 'server-crt.pem'))
                });

                server.on('request', function (req, res) {
                    res.statusCode = 200;
                    res.setHeader('Content-Type', 'text/plain');
                    res.setHeader('Content-Encoding', 'deflate');
                    // eslint-disable-next-line n/handle-callback-err
                    zlib.deflate('thisisadeflatedresponsetoo', function (err, buffer) {
                        res.end(buffer);
                    });
                });

                server.on('listening', function () {
                    port = server.address().port;
                    done();
                });

                server.listen(0, 'localhost');
            });

            after('Stop HTTPS server', function (done) {
                server.close(); // todo: wait for the server connections to drain
                done();
            });

            it('should handle deflate responses', function (mochaDone) {
                var errored = false,
                    runner = new runtime.Runner(),
                    rawCollection = {
                        variables: [],
                        info: {
                            name: 'Deflate',
                            _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                            description: '',
                            schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                        },
                        item: [
                            {
                                id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                                name: 'First Request',
                                request: {
                                    url: 'https://localhost:' + port + '/',
                                    method: 'GET'
                                }
                            }
                        ]
                    },
                    collection = new sdk.Collection(rawCollection),
                    testables = {
                        iterationsStarted: [],
                        iterationsComplete: [],
                        itemsStarted: {},
                        itemsComplete: {}
                    }, // populate during the run, and then perform tests on it, at the end.

                    /**
                     * Since each callback runs in a separate callstack, this helper function
                     * ensures that any errors are forwarded to mocha
                     *
                     * @param func
                     */
                    check = function (func) {
                        try { func(); }
                        catch (e) { errored = true; mochaDone(e); }
                    };

                runner.run(collection, {
                    iterationCount: 1,
                    requester: {
                        followRedirects: false,
                        strictSSL: false
                    }
                }, function (err, run) {
                    var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                    expect(err).to.be.null;
                    run.start({
                        start (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.deep.include({
                                    position: 0,
                                    iteration: 0,
                                    length: 1,
                                    cycles: 1,
                                    eof: false,
                                    empty: false,
                                    bof: true,
                                    cr: false
                                });
                                expect(cursor).to.have.property('ref');

                                // Set this to true, and verify at the end, so that the test will fail even if this
                                // callback is never called.
                                testables.started = true;
                            });
                        },
                        beforeIteration (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                testables.iterationsStarted.push(cursor.iteration);
                                runStore.iteration = cursor.iteration;
                            });
                        },
                        iteration (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.have.property('iteration', runStore.iteration);

                                testables.iterationsComplete.push(cursor.iteration);
                            });
                        },
                        beforeItem (err, cursor, item) {
                            check(function () {
                                expect(err).to.be.null;

                                testables.itemsStarted[cursor.iteration] =
                                    testables.itemsStarted[cursor.iteration] || [];
                                testables.itemsStarted[cursor.iteration].push(item);
                                runStore.position = cursor.position;
                                runStore.ref = cursor.ref;
                            });
                        },
                        item (err, cursor, item) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.deep.include({
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                testables.itemsComplete[cursor.iteration] =
                                    testables.itemsComplete[cursor.iteration] || [];
                                testables.itemsComplete[cursor.iteration].push(item);
                            });
                        },
                        beforePrerequest (err, cursor, events) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                expect(events).to.be.empty;
                            });
                        },
                        prerequest (err, cursor, results) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                // This collection has no pre-request scripts
                                expect(results).to.be.empty;
                            });
                        },
                        beforeTest (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        test (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        beforeRequest (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        request (err, cursor, response, request) {
                            check(function () {
                                expect(err).to.be.null;

                                expect(request.url.toString()).to.be.ok;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                expect(response).to.have.property('code', 200);
                                expect(response.text()).to.equal('thisisadeflatedresponsetoo');
                                expect(request).to.be.ok;
                            });
                        },
                        done (err) {
                            check(function () {
                                expect(err).to.be.null;
                                !errored && mochaDone();
                            });
                        }
                    });
                });
            });
        });

        describe('GZip', function () {
            var port,
                server,
                fs = require('fs'),
                path = require('path');

            before('Start HTTPS server', function (done) {
                var https = require('https');

                server = https.createServer({
                    key: fs.readFileSync(path.join(__dirname, 'data', 'server-key.pem')),
                    cert: fs.readFileSync(path.join(__dirname, 'data', 'server-crt.pem'))
                });

                // Keep the serialized Keep-Alive header stable when Node changes its default timeout.
                server.keepAliveTimeout = 5000;
                server.on('request', function (req, res) {
                    res.statusCode = 200;
                    res.setHeader('Content-Type', 'text/plain');
                    res.setHeader('Content-Encoding', 'gzip');
                    // eslint-disable-next-line n/handle-callback-err
                    zlib.gzip('thisisagzippedresponse', function (err, buffer) {
                        res.end(buffer);
                    });
                });

                server.on('listening', function () {
                    port = server.address().port;
                    done();
                });

                server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT;
                server.listen(0, 'localhost');
            });

            after('Stop HTTPS server', function (done) {
                server.close();
                done();
            });

            it('should handle gzip responses', function (mochaDone) {
                var errored = false,
                    runner = new runtime.Runner(),
                    rawCollection = {
                        variables: [],
                        info: {
                            name: 'NewmanSetNextRequest',
                            _postman_id: 'd6f7bb29-2258-4e1b-9576-b2315cf5b77e',
                            description: '',
                            schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json'
                        },
                        item: [
                            {
                                id: 'bf0a6006-c987-253a-525d-9f6be7071210',
                                name: 'First Request',
                                event: [
                                    {
                                        listen: 'test',
                                        script: {
                                            type: 'text/javascript',
                                            exec: 'tests[\'worked\'] = responseCode.code === 302;'
                                        }
                                    }
                                ],
                                request: {
                                    url: 'https://localhost:' + port + '/',
                                    method: 'GET'
                                }
                            }
                        ]
                    },
                    collection = new sdk.Collection(rawCollection),
                    testables = {
                        iterationsStarted: [],
                        iterationsComplete: [],
                        itemsStarted: {},
                        itemsComplete: {}
                    }, // populate during the run, and then perform tests on it, at the end.

                    /**
                     * Since each callback runs in a separate callstack, this helper function
                     * ensures that any errors are forwarded to mocha
                     *
                     * @param func
                     */
                    check = function (func) {
                        try { func(); }
                        catch (e) { errored = true; mochaDone(e); }
                    };

                runner.run(collection, {
                    iterationCount: 1,
                    requester: {
                        followRedirects: false,
                        strictSSL: false
                    }
                }, function (err, run) {
                    var runStore = {}; // Used for validations *during* the run. Cursor increments, etc.

                    expect(err).to.be.null;
                    run.start({
                        start (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.deep.include({
                                    position: 0,
                                    iteration: 0,
                                    length: 1,
                                    cycles: 1,
                                    eof: false,
                                    empty: false,
                                    bof: true,
                                    cr: false
                                });
                                expect(cursor).to.have.property('ref');

                                // Set this to true, and verify at the end, so that the test will fail even if this
                                // callback is never called.
                                testables.started = true;
                            });
                        },
                        beforeIteration (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                testables.iterationsStarted.push(cursor.iteration);
                                runStore.iteration = cursor.iteration;
                            });
                        },
                        iteration (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.have.property('iteration', runStore.iteration);

                                testables.iterationsComplete.push(cursor.iteration);
                            });
                        },
                        beforeItem (err, cursor, item) {
                            check(function () {
                                expect(err).to.be.null;

                                testables.itemsStarted[cursor.iteration] =
                                    testables.itemsStarted[cursor.iteration] || [];
                                testables.itemsStarted[cursor.iteration].push(item);
                                runStore.position = cursor.position;
                                runStore.ref = cursor.ref;
                            });
                        },
                        item (err, cursor, item) {
                            check(function () {
                                expect(err).to.be.null;
                                expect(cursor).to.deep.include({
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                testables.itemsComplete[cursor.iteration] =
                                    testables.itemsComplete[cursor.iteration] || [];
                                testables.itemsComplete[cursor.iteration].push(item);
                            });
                        },
                        beforePrerequest (err, cursor, events) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                expect(events).to.be.empty;
                            });
                        },
                        prerequest (err, cursor, results) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                // This collection has no pre-request scripts
                                expect(results).to.be.empty;
                            });
                        },
                        beforeTest (err, cursor, events) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                // This collection has no pre-request scripts
                                expect(events).to.have.lengthOf(1);
                            });
                        },
                        test (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        beforeRequest (err, cursor) {
                            check(function () {
                                expect(err).to.be.null;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });
                            });
                        },
                        request (err, cursor, response, request) {
                            check(function () {
                                expect(err).to.be.null;

                                expect(request.url.toString()).to.be.ok;

                                // Sanity
                                expect(cursor).to.deep.include({
                                    iteration: runStore.iteration,
                                    position: runStore.position,
                                    ref: runStore.ref
                                });

                                expect(response).to.have.property('code', 200);
                                expect(response.text()).to.equal('thisisagzippedresponse');
                                expect(request).to.be.ok;
                                expect(response.size()).to.eql({
                                    body: 42, header: 173, total: 215
                                });
                            });
                        },
                        done (err) {
                            check(function () {
                                expect(err).to.be.null;
                                !errored && mochaDone();
                            });
                        }
                    });
                });
            });
        });
    });
});
