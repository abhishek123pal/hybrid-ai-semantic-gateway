import {pipeline} from '@xenova/transformers';
let embedderPipeline:any=null;

export async function initLocalEmbedder(){
    if(!embedderPipeline){
        console.log('⏳ [Local AI]:Loading all-MINILM-L6-v2 ONNX model into runtime RAM...');
        const start=Date.now();
        embedderPipeline=await pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2');
      
        console.log(`✅ [Local AI]:Model loaded successfully ${Date.now()-start}ms (0MB API cost).`);
    }
}
export async function  getLocalEmbedding(text: string): Promise<number[]>{
    if(!embedderPipeline){
        await initLocalEmbedder();
    }
    const output= await embedderPipeline(text,{pooling:'mean',normalize:true});
    return Array.from(output.data);
}