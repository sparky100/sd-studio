import { prepareAsk } from './askContext.js';
self.onmessage = ({ data }) => {
  try { self.postMessage({ result: prepareAsk(data.model, data.question) }); }
  catch (error) { self.postMessage({ error: error.message || 'Unable to prepare model context.' }); }
};
