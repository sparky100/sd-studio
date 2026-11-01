import { studyModelConvergence, stockComparison, DT_STUDY_BUDGET } from './studyModelConvergence.js';
import { halvingComparisons, halvingDifferences } from './convergenceStudy.js';

// Dedicated worker: termination interrupts even a long synchronous model run.
self.onmessage = async ({ data }) => {
  if (data?.type !== 'ASSESS') return;
  try {
    const report = await studyModelConvergence(data.model, {
      ...DT_STUDY_BUDGET,
      onRunStart: progress => self.postMessage({ type: 'START', progress }),
      onProgress: progress => self.postMessage({ type: 'PROGRESS', progress }),
    });
    // Do not send complete simulation trajectories back to the UI.
    const { runs, ...summary } = report;
    self.postMessage({ type: 'RESULT', report: {
      ...summary, testedDts: (runs || []).map(r => r.dt),
      differences: halvingDifferences(runs, stockComparison(data.model)),
      comparisons: halvingComparisons(runs, stockComparison(data.model)),
    } });
  } catch (error) {
    self.postMessage({ type: 'ERROR', message: String(error?.message || error) });
  }
};
