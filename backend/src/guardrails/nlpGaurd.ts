import natural from 'natural';
const tokenizer=new natural.WordTokenizer();
const STOP_WORDS= new Set([
    'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves', 'you', 'your', 'yours',
  'he', 'him', 'his', 'himself', 'she', 'her', 'hers', 'herself', 'it', 'its', 'itself',
  'they', 'them', 'their', 'theirs', 'themselves', 'what', 'which', 'who', 'whom', 'this',
  'that', 'these', 'those', 'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing', 'a', 'an', 'the',
  'and', 'but', 'if', 'or', 'because', 'as', 'until', 'while', 'of', 'at', 'by', 'for',
  'with', 'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after',
  'above', 'below', 'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under',
  'again', 'further', 'then', 'once', 'here', 'there', 'when', 'where', 'why', 'how',
  'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
  'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 's', 't', 'can',
  'will', 'just', 'don', 'should', 'now', 'tell', 'give', 'want', 'show', 'get'
])
export function  extractDynamicKeywords(text:string):string[]{
    const cleanText=text.toLowerCase().replace(/[^a-zA-Z0-9/s]/g,' ');
    const tokens =tokenizer.tokenize(cleanText)||[];
    //filter empty spaces ,short notes,and common stop words
    const filteredKeywords=tokens.filter((token)=> token.length>2 && !STOP_WORDS.has(token));
    return Array.from(new Set(filteredKeywords));
}
export function runContextualGuardrail(incomingQuery:string,cachedKeywords:string[]):boolean{
    if(cachedKeywords.length===0)return true;

    const incomingClean=incomingQuery.toLowerCase();
    let matchCount=0;
    cachedKeywords.forEach((keyword)=>{
      if(incomingClean.includes(keyword.toLowerCase())){
        matchCount++;
      }
    });
    const overlapRatio=matchCount/cachedKeywords.length;
    console.log(`🔍 [Guardrail Audit]: Keyword Overlap Ratio calculated at ${(overlapRatio * 100).toFixed(2)}%`);
return overlapRatio>=0.50;
}