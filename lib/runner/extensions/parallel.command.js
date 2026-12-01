var _ = require('lodash'),
    Item = require('postman-collection').Item,
    { prepareVaultVariableScope, prepareVariablesScope,
        getIterationData, processExecutionResult
    } = require('../util');

/**
 * Adds options
 * disableSNR:Boolean
 *
 * @type {Object}
 */
module.exports = {
    init: function (done) {
        // bail out if iterations are not parallelized
        if (!this.areIterationsParallelized) {
            return done();
        }

        var state = this.state;

        // ensure that the environment, globals and collectionVariables are in VariableScope instance format
        prepareVariablesScope(state);
        // prepare the vault variable scope
        prepareVaultVariableScope(state.vaultSecrets);

        // create the partition manager and partition the iterations
        this.partitionManager.createPartitions();
        const { partitions } = this.partitionManager;

        // queue a parallel command for each of our partitions
        partitions.forEach((partition) => {
            this.queue('parallel', {
                coords: partition.cursor.current(),
                static: true,
                start: true
            });
        });

        done();
    },

    triggers: ['beforeIteration', 'iteration'],

    prototype: {
        /**
         * Starts a parallel iteration
         *
         * @param {Number} index - The index of the partition to run
         * @param {Object} localVariables - Local variables for the iteration
         * @param {Function} callback - The callback to call when the iteration is complete
         */
        startParallelIteration (index, localVariables, callback) {
            this.partitionManager.runSinglePartition(index, localVariables, callback);
        },

        /**
         * Stops a parallel iteration
         *
         * @param {Number} index - The index of the partition to stop
         * @param {Function} callback - The callback to call when the iteration is complete
         */
        stopParallelIteration (index, callback) {
            this.partitionManager.stopSinglePartition(index, callback);
        }
    },

    process: {
        /**
         * This processor queues partitions in parallel.
         *
         * @param {Object} payload -
         * @param {Object} payload.coords -
         * @param {Boolean} [payload.static=false] -
         * @param {Function} next -
         */
        parallel (payload, next) {
            var partitionIndex = payload.coords.partitionIndex,
                partition = this.partitionManager.partitions[partitionIndex],
                generation = payload.coords.partitionGeneration,
                coords,
                item,
                delay;

            if (partition.stopped || (generation !== undefined && generation !== partition.generation)) {
                return next();
            }

            coords = payload.static ? payload.coords : partition.cursor.whatnext(payload.coords);
            item = this.state.items[coords.position];

            if (coords.empty) {
                return next();
            }

            if (payload.stopRunNow) {
                this.triggers.iteration(null, coords);

                return next();
            }

            // if it is a beginning of a run, we need to raise events for iteration start
            if (payload.start) {
                this.triggers.beforeIteration(null, coords);
            }

            // since we will never reach coords.eof for some partitions because each cursor
            // contains cycles for the entire run, we are breaking off early here.
            // this has been done to keep the contract of a cursor intact.
            // cycles is defined as "number of iterations in the run"
            if (!this.options.customParallelIterations &&
                coords.iteration === partition.startIndex + coords.partitionCycles) {
                this.triggers.iteration(null, payload.coords);

                return next();
            }

            if (coords.cr) {
                delay = _.get(this.options, 'delay.iteration', 0);

                this.triggers.iteration(null, payload.coords);
                this.triggers.beforeIteration(null, coords);
            }


            if (coords.eof) {
                this.triggers.iteration(null, coords);

                return next();
            }

            this.queueDelay(function () {
                if (partition.stopped || (generation !== undefined && generation !== partition.generation)) {
                    return;
                }

                // A stopped execution may never reach the item completion that restores
                // request mutations. Keep its item private so neither cancellation nor a
                // late completion can change the next occupant's request. Preserve the
                // parent chain for inherited scripts, auth and protocol behavior.
                var executionItem = item;

                if (this.options.customParallelIterations) {
                    executionItem = new Item(item.toJSON());
                    executionItem.setParent(item.parent());
                }

                this.queue('item', {
                    item: executionItem,
                    coords: generation === undefined ? coords : { ...coords, partitionGeneration: generation },
                    data: this.options.customParallelIterations ?
                        partition.iterationData :
                        getIterationData(this.state.data, coords.iteration + partition.startIndex),
                    environment: partition.variables.environment,
                    globals: partition.variables.globals,
                    vaultSecrets: this.state.vaultSecrets,
                    collectionVariables: partition.variables.collectionVariables,
                    _variables: partition.variables._variables
                }, function (executionError, executions) {
                    // A stopped instruction may finish after its slot has been reused.
                    // It must not move the new cursor or queue work for the new occupant.
                    if (partition.stopped || (generation !== undefined && generation !== partition.generation)) {
                        return;
                    }

                    // Use shared utility function to process execution results and handle SNR logic
                    var result = processExecutionResult({
                            coords: coords,
                            executions: executions,
                            executionError: executionError,
                            runnerOptions: this.options,
                            snrHash: this.snrHash,
                            items: this.state.items
                        }),
                        nextCoords,
                        cursorIteration,
                        seekingToStart,
                        stopRunNow;

                    // Update the snrHash if it was created/updated by the utility function
                    this.snrHash = result.snrHash;

                    nextCoords = result.nextCoords;
                    seekingToStart = result.seekingToStart;
                    stopRunNow = result.stopRunNow;


                    // Custom-mode coordinates expose the partition's logical iteration, while the
                    // scheduling cursor still handles a single cycle per host invocation.
                    cursorIteration = this.options.customParallelIterations ? 0 : nextCoords.iteration;
                    partition.cursor.seek(nextCoords.position, cursorIteration, function (err, chngd, coords) {
                        // this condition should never arise, so better throw error when this happens
                        if (err) {
                            throw err;
                        }

                        if (this.options.customParallelIterations) {
                            coords.iteration = nextCoords.iteration;
                            coords.bof = coords.position === 0 && coords.iteration === 0;
                        }

                        this.queue('parallel', {
                            coords: {
                                ...coords,
                                partitionIndex,
                                ...(generation !== undefined && { partitionGeneration: generation })
                            },
                            static: seekingToStart,
                            stopRunNow: stopRunNow
                        });
                    }, this);
                });
            }.bind(this), {
                time: delay,
                source: 'iteration',
                cursor: coords
            }, next);
        }
    }
};
