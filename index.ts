import { ChromaClient } from "chromadb";

import dotenv from 'dotenv';
import fs from 'fs'
import OpenAI from 'openai';
import { generateKey } from "crypto";
import { chunkHashData } from "./chunkDBhash";
import crypto from 'crypto';
import { Messages } from "openai/resources/chat/completions.mjs";
import { Content } from "openai/resources/skills/content.mjs";



dotenv.config();

const openai_cielnt=new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENAI_API_KEY,
  defaultHeaders: {
    "HTTP-Referer": "<YOUR_SITE_URL>", // Optional. Site URL for rankings on openrouter.ai.
    "X-OpenRouter-Title": "<YOUR_SITE_NAME>", // Optional. Site title for rankings on openrouter.ai.
  },
});




const chorma_client=new ChromaClient();







const collection=await chorma_client.getOrCreateCollection({
    name:'BegRag',
    
   
})

const files = fs.readdirSync("./news_articles");

let documents=[];

for (const filename of files){
    const file_text:string=fs.readFileSync(`./news_articles/${filename}`,{encoding:'utf8',flag:'r'});
    documents.push({"id":filename, "text":file_text});
}



//function to split the documents into text
const chunk_size=1000;
const chunk_overlap=20; // this is to give better context
function text_split(text:string){
    let chunks=[];
    let start=0;
    while (start<text.length){
        
        let end=start+chunk_size;
        const curr_Chunk=text.slice(start,end);
        const currHash=crypto.createHash('sha256').update(curr_Chunk, 'utf8').digest('hex');
        
        if(!chunkHashData.has(currHash)){
          
                 chunks.push(curr_Chunk);
                 chunkHashData.add(currHash);
        }

       
       
        start=end-chunk_overlap;
    }
    
    return chunks;
}

let chunked_documents=[];

for (const docs of documents){

    const chunks=text_split(docs.text);
    for (const [i,chunk] of chunks.entries()){
        chunked_documents.push({
            "id":`${docs.id}_chunk${i+1}`,
            "text":chunk
        });

    }

    
}





async function get_openai_embedding(text:string){
    const response=await openai_client.embeddings.create({
        model:"text-embedding-3-small",
        input:text,
    });
    const embedding=response.data[0]?.embedding;  
    return embedding;


}


for (const doc of chunked_documents) {

    doc.embedding = await get_openai_embedding(doc.text);    
    await collection.upsert({
        ids: [doc.id],
        documents: [doc.text],
        embeddings: [doc.embedding]
    });
    // console.log(doc);
}


// // // Getting relevant chunks
async function query_document(question:string) {

    const query_embedding=await get_openai_embedding(question);
    

    const results = await collection.query({
        queryEmbeddings: [query_embedding],
        nResults: 2
    });
    return results.documents[0];

}


//function to get the output
async function generate_response(question,related_chunks) {

    const context=related_chunks.join("\n\n");

    const prompt=`"You are an assistant for question-answering tasks. Use the following pieces of "
        "retrieved context to answer the question. If you don't know the answer, say that you "
        "don't know. Use three sentences maximum and keep the answer concise."
        "context is" ${context}  and Question is ${question}`;

        const answer=await openai_client.chat.completions.create({
                    model: '~openai/gpt-sol-latest',
                    max_tokens: 200,
                    messages: [
                    {
                        role: 'user',
                        content: prompt,
                    },
                    ],
                });

                return (answer.choices[0].message.content);
                    
}

const question="tell me about databricks"

const related_Chunks:string[]=await query_document(question);
const answer=await generate_response(question,related_Chunks);
console.log(answer);


