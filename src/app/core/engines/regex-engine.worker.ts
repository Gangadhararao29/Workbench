import { evaluateTestCase, RegexWorkerRequest, RegexWorkerResponse } from './regex-engine';

const workerScope = globalThis as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<RegexWorkerRequest>) => void,
  ): void;
  postMessage(message: RegexWorkerResponse): void;
};

workerScope.addEventListener('message', ({ data }) => {
  workerScope.postMessage({
    requestId: data.requestId,
    results: data.testCases.map((testCase) => ({
      id: testCase.id,
      text: testCase.text,
      ...evaluateTestCase(testCase.text, data.pattern, data.flags, data.replacement),
    })),
  });
});
