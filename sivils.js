const fs=require('fs'),crypto=require('crypto'),{spawn,execFileSync}=require('child_process'),https=require('https'),http=require('http');
const PORT=parseInt(process.env.PORT||process.env.SERVER_PORT||'7783');
const SNI='panel.sivils.net';
const log=s=>console.log('[launcher] '+s);
function dl(url,file){return new Promise((res,rej)=>{https.get(url,{headers:{'User-Agent':'node'}},r=>{if(r.statusCode>=300&&r.statusCode<400)return dl(r.headers.location,file).then(res,rej);if(r.statusCode!==200)return rej(new Error('HTTP '+r.statusCode));const w=fs.createWriteStream(file);r.pipe(w);w.on('finish',()=>w.close(res));}).on('error',rej);});}
const cap=(...a)=>execFileSync(a[0],a.slice(1),{encoding:'utf8'});
(async()=>{
 log('arch='+process.arch+' port='+PORT+' dir='+process.cwd());
 const arch=process.arch==='arm64'?'arm64':'amd64';
 if(!fs.existsSync('sing-box')){
  const url='https://github.com/SagerNet/sing-box/releases/download/v1.14.11/sing-box-1.14.11-linux-'+arch+'.tar.gz';
  log('downloading '+url); await dl(url,'sb.tar.gz');
  log('downloaded '+fs.statSync('sb.tar.gz').size);
  cap('tar','xzf','sb.tar.gz','--strip-components=1','sing-box-1.14.11-linux-'+arch+'/sing-box');
 }
 fs.chmodSync('sing-box',0o755);
 log(cap('./sing-box','version').split('\n')[0]);
 if(!fs.existsSync('config.json')){
  const pass=crypto.randomBytes(16).toString('hex');
  const tls=cap('./sing-box','generate','tls-keypair',SNI);
  const i1=tls.indexOf('-----BEGIN'),i2=tls.indexOf('-----BEGIN',i1+10);
  const first=tls.slice(i1,i2).trim()+'\n',second=tls.slice(i2).trim()+'\n';
  fs.writeFileSync('key.pem',first.includes('PRIVATE KEY')?first:second);
  fs.writeFileSync('cert.pem',first.includes('PRIVATE KEY')?second:first);
  const cfg={log:{level:'info',timestamp:true},inbounds:[
   {type:'hysteria2',tag:'hy2-in',listen:'::',listen_port:PORT,users:[{name:'sivils',password:pass}],tls:{enabled:true,server_name:SNI,certificate_path:'cert.pem',key_path:'key.pem',alpn:['h3']}}
  ],outbounds:[{type:'direct',tag:'direct'}],route:{final:'direct'}};
  fs.writeFileSync('config.json',JSON.stringify(cfg,null,1));
  log('SIVILS_PASS='+pass);
 } else {
  const cfg=JSON.parse(fs.readFileSync('config.json','utf8'));
  log('SIVILS_PASS='+cfg.inbounds[0].users[0].password);
  log('config exists, reusing');
 }
 cap('./sing-box','check','-c','config.json'); log('config check ok');
 http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,hy2:PORT,sni:SNI}));}).listen(PORT,()=>log('health tcp '+PORT));
 const run=()=>{log('starting sing-box');const p=spawn('./sing-box',['run','-c','config.json'],{stdio:'inherit'});
  p.on('exit',c=>{log('sing-box exited code='+c+', restart in 5s');setTimeout(run,5000);});};
 run();
})().catch(e=>{console.error('[launcher] FATAL',e);process.exit(1);});
