export const pipeline = async () => {
  throw new Error('transformers.module.js not generated. Run: npm install && npm run build');
};

export const env = {
  allowLocalModels: false,
  useBrowserCache: true,
  backends: {
    onnx: {
      wasm: {
        wasmPaths: {}
      }
    }
  }
};