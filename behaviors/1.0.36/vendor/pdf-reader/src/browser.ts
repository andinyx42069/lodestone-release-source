/// <reference path="./pdfjsDistLegacy.d.ts" />

import workerSource from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw';
import { setBehaviorPdfWorkerFactory } from './index';

setBehaviorPdfWorkerFactory(createPrivatePdfWorker);

function createPrivatePdfWorker(): Worker {
  const bootstrap = 'for(const n of ["debug","info","log","warn","error"]){try{self.console[n]=()=>{}}catch{}}\n';
  const url = URL.createObjectURL(new Blob([bootstrap, workerSource], { type: 'text/javascript' }));
  try {
    return new Worker(url, { type: 'module' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export * from './index';
