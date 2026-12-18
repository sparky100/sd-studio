import { prepareAsk } from './askContext.js';
self.onmessage = ({ data }) => {
  try { self.postMessage({ result: prepareAsk(data.model, data.question, data.run || null) }); }
  catch (error) { self.postMessage({ error: error.message || 'Unable to prepare model context.' }); }
};
