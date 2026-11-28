import {readdir,readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
const files=await readdir('dist',{recursive:true,withFileTypes:true});
let javascript=0;
for(const f of files.filter(x=>x.isFile())){
 const path=f.parentPath+'/'+f.name,bytes=await readFile(path);
 if(/github_pat_[a-z\d_]{20,}|gh[pousr]_[a-z\d]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|"scheduledDate"\s*:\s*"20[0-9][0-9]-/i.test(bytes.toString('utf8')))throw Error('Sensitive content in '+path);
 if(/\.js$/.test(path))javascript+=gzipSync(bytes).length;
}
if(javascript>180000)throw Error('JavaScript exceeds the 180 kB gzip release budget.');
console.log('Static release scan passed. Compressed JavaScript:',javascript,'bytes.');
