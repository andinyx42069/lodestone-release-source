declare module '*?worker' {
  const WorkerConstructor: {
    new (options?: WorkerOptions): Worker;
  };
  export default WorkerConstructor;
}

declare module '*?worker&inline' {
  const WorkerConstructor: {
    new (options?: WorkerOptions): Worker;
  };
  export default WorkerConstructor;
}

declare module '*?raw' {
  const source: string;
  export default source;
}
