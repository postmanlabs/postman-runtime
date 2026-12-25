var expect = require('chai').expect;

describe('Parallel iteration data', function () {
    describe('with distinct rows and two partitions', function () {
        var testrun;

        before(function (done) {
            this.run({
                collection: {
                    item: [{
                        request: 'https://postman-echo.com/get?v={{v}}'
                    }]
                },
                iterationCount: 4,
                data: [
                    { v: 'row0' },
                    { v: 'row1' },
                    { v: 'row2' },
                    { v: 'row3' }
                ],
                maxConcurrency: 2
            }, function (err, results) {
                testrun = results;

                done(err);
            });
        });

        it('should complete the run', function () {
            expect(testrun).to.be.ok;
            expect(testrun.done.getCall(0).args[0]).to.not.exist;
            expect(testrun).to.nested.include({
                'done.calledOnce': true,
                'start.calledOnce': true
            });
        });

        it('should run every iteration', function () {
            expect(testrun.iteration.callCount).to.equal(4);
            expect(testrun.request.callCount).to.equal(4);
        });

        it('should use every data row exactly once', function () {
            var rows = [];

            testrun.request.args.forEach(function (args) {
                rows.push(new URL(args[3].url.toString()).searchParams.get('v'));
            });

            expect(rows.sort()).to.eql(['row0', 'row1', 'row2', 'row3']);
        });
    });
});
