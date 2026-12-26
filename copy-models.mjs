import {copyFileSync,mkdirSync,readdirSync} from 'node:fs';
const source='node_modules/@vladmandic/face-api/';
mkdirSync('public/scan',{recursive:true});
copyFileSync(source+'dist/face-api.js','public/scan/face-api.js');
copyFileSync(source+'LICENSE','public/scan/LICENSE');
for(const file of readdirSync(source+'model'))if(/^(tiny_face_detector|face_landmark_68_model|face_recognition)/.test(file))copyFileSync(source+'model/'+file,'public/scan/'+file);
