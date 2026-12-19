// Ephemeral CI-only issuer and signed test tokens. Never deploy this service.
import {createServer} from 'node:http';
import {generateKeyPairSync,sign} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const issuer='http://127.0.0.1:8765';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'ci',alg:'RS256',use:'sig'};
const ec=generateKeyPairSync('ec',{namedCurve:'P-256'});
const ecJwk={...ec.publicKey.export({format:'jwk'}),kid:'ci-ec',alg:'ES256',use:'sig'};
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function token(sub,aud='authenticated',exp=Math.floor(Date.now()/1000)+600,iss=issuer,elliptic=false,is_anonymous=false){
 const body=b64({alg:elliptic?'ES256':'RS256',kid:elliptic?'ci-ec':'ci',typ:'JWT'})+'.'+b64({sub,aud,iss,iat:Math.floor(Date.now()/1000),exp,is_anonymous});
 return body+'.'+sign('sha256',Buffer.from(body),elliptic?{key:ec.privateKey,dsaEncoding:'ieee-p1363'}:privateKey).toString('base64url');
}
const member='10000000-0000-0000-0000-000000000002';
writeFileSync('/tmp/afc-ci-tokens.json',JSON.stringify({guest:token("10000000-0000-0000-0000-000000000222",undefined,undefined,undefined,false,true),guestSecond:token("10000000-0000-0000-0000-000000000223",undefined,undefined,undefined,false,true),member:token(member),memberEC:token(member,'authenticated',Math.floor(Date.now()/1000)+600,issuer,true),nonmember:token('10000000-0000-0000-0000-000000000003'),writer:token('10000000-0000-0000-0000-000000000001'),wrongAudience:token(member,'wrong'),expired:token(member,'authenticated',Math.floor(Date.now()/1000)-300),wrongIssuer:token(member,'authenticated',Math.floor(Date.now()/1000)+600,'https://wrong.invalid')}),{mode:0o600});
createServer((req,res)=>{res.setHeader('Content-Type','application/json');if((req.url==='/jwks'||req.url==='/.well-known/jwks.json'))res.end(JSON.stringify({keys:[jwk,ecJwk]}));else if(req.url?.includes('openid-configuration')||req.url?.includes('oauth-authorization-server'))res.end(JSON.stringify({issuer,jwks_uri:issuer+'/jwks',id_token_signing_alg_values_supported:['RS256']}));else{res.statusCode=404;res.end('{}');}}).listen(8765,'127.0.0.1');
