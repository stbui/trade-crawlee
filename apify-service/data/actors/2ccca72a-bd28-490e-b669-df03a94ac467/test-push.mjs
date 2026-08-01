import { setupCrawlee } from './sdk/crawlee-adapter.mjs';
const { Dataset } = await setupCrawlee();
await Dataset.pushData([{ a: 1 }, { a: 2 }, { a: 3 }]);
console.log('pushed');
