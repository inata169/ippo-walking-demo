import * as THREE from 'three';
import {OrbitControls} from '../../assets/OrbitControls.js';
import {samplePose,groundAt,caneElbowBetween,timingFor} from './gait.js?v=0.5.1';
const V=(x,y,z)=>new THREE.Vector3(x,y,z),up=V(0,1,0);
const material=(color,roughness=.8)=>new THREE.MeshStandardMaterial({color,roughness});
export function buildAvatar(scene){
 const navy=material('#203653'),blue=material('#286597'),light=material('#b7d4e6'),
   skin=material('#dfac86'),hair=material('#343440'),orange=material('#f77324'),
   white=material('#fafafa'),rubber=material('#243346'),metal=material('#42637a',.35);
 const meshes=[];
 function mesh(geometry,mat,parent=scene){
   const m=new THREE.Mesh(geometry,mat);m.castShadow=true;m.receiveShadow=true;
   parent.add(m);meshes.push(m);return m;
 }
 const ball=new THREE.SphereGeometry(1,24,16);
 function oval(parent,mat,x,y,z,w,h,d){
   const m=mesh(ball,mat,parent);m.position.set(x,y,z);m.scale.set(w,h,d);return m;
 }
 // Rings run from bottom to top. Limb profiles use fractions of segment length.
 function form(parent,mat,rings,depth=1){
   const points=rings.map(([y,r])=>new THREE.Vector2(r,y));
   const m=mesh(new THREE.LatheGeometry(points,28),mat,parent);m.scale.z=depth;return m;
 }
 function group(parent=scene){const g=new THREE.Group();parent.add(g);return g;}
 function orient(m,a,b){
   const d=b.clone().sub(a);m.position.copy(a);m.scale.y=d.length();
   m.quaternion.setFromUnitVectors(up,d.normalize());
 }
 const pelvis=group(),body=group(),head=group();
 oval(pelvis,navy,0,0,-.01,.18,.13,.132);
 form(body,blue,[[.026,0],[.026,.173],[.06,.17],[.15,.151],[.21,.153],[.32,.186],[.39,.203],[.425,.19],[.453,.144],[.473,.075],[.47,0]],.69);
 form(body,light,[[.027,.174],[.044,.174]],.7);
 form(body,navy,[[.46,.123],[.477,.076],[.48,.058]],.71);
 oval(body,skin,0,.498,0,.059,.083,.055);
 oval(head,skin,0,0,0,.096,.133,.107);
 oval(head,skin,0,-.055,.027,.075,.074,.068);
 oval(head,hair,0,.068,-.019,.102,.088,.107);
 oval(head,hair,0,.023,-.06,.09,.096,.061);
 oval(head,skin,0,-.02,.105,.014,.021,.015);
 const legs={},arms={};
 for(const side of ['right','left']){
   const sign=side==='right'?-1:1;
   oval(head,skin,.093*sign,-.012,-.007,.015,.026,.019);
   oval(head,hair,.036*sign,.009,.099,.007,.006,.005);
   const thigh=form(scene,navy,[[-.15,0],[-.1,.065],[0,.087],[.22,.091],[.46,.082],[.76,.065],[.97,.06],[1.08,.046],[1.12,0]]);
   const shin=form(scene,light,[[0,.052],[.15,.059],[.32,.065],[.48,.06],[.74,.043],[.93,.036],[1,.04]]);
   const knee=oval(scene,blue,0,0,0,.062,.061,.064);
   const foot=group();
   oval(foot,white,0,.002,0,.05,.048,.058);
   oval(foot,white,0,-.016,.045,.062,.045,.141);
   const toe=oval(foot,blue,0,-.03,.124,.064,.029,.071);
   for(let i=0;i<3;i++)oval(foot,navy,0,.016-i*.006,.071+i*.017,.041,.005,.006);
   const sole=new THREE.Shape();
   sole.moveTo(-.05,-.059);sole.bezierCurveTo(-.051,-.115,.051,-.115,.05,-.059);
   sole.bezierCurveTo(.043,.04,.074,.064,.064,.146);
   sole.bezierCurveTo(.058,.218,-.058,.218,-.064,.146);
   sole.bezierCurveTo(-.074,.064,-.043,.04,-.05,-.059);
   const base=mesh(new THREE.ExtrudeGeometry(sole,{depth:.013,bevelSize:.003,bevelThickness:.003,bevelSegments:2}),rubber,foot);
   base.rotation.x=Math.PI/2;base.position.y=-.047;
   // The extruded outline lies in local XY; its bottom is z = .016.
   const outline=sole.getPoints(24);
   legs[side]={thigh,shin,knee,foot,toe,outline};
   const upper=group();
   form(upper,blue,[[-.21,0],[-.18,.038],[-.09,.06],[.04,.066],[.49,.057],[.55,.056],[.56,0]]);
   const band=form(upper,light,[[.44,.059],[.54,.058]]);
   form(upper,skin,[[.53,.048],[.9,.041],[1,.04]]);
   const lower=form(scene,skin,[[0,.04],[.23,.045],[.5,.039],[.94,.028],[1,.029]]);
   const hand=group();
   oval(hand,skin,0,0,0,.034,.059,.04);
   oval(hand,skin,-sign*.025,.004,.025,.015,.035,.017);
   arms[side]={upper,lower,band,hand,elbow:oval(scene,skin,0,0,0,.041,.042,.041)};
 }
 const cane=group();
 const caneLength=.925;
 form(cane,metal,[[.015,.012],[caneLength,.014]]);
 form(cane,rubber,[[0,0],[0,.024],[.03,.022],[.047,.014]]);
 oval(cane,rubber,0,caneLength,-.008,.022,.022,.088);
 form(cane,orange,[[.047,.014],[.073,.014]]);
 function update(p,c){
   const h=V(p.hip.x,p.hip.y,p.hip.z);
   pelvis.position.copy(h);pelvis.rotation.set(p.pelvicPitch,p.pelvicYaw,p.pelvicRoll);
   body.position.copy(h);body.rotation.set(p.forwardLean,-p.pelvicYaw*.5,-p.lean);
   const bodyPoint=(x,y,z=0)=>V(x,y,z).applyQuaternion(body.quaternion).add(h);
   head.position.copy(bodyPoint(0,.618,.015));head.rotation.set(0,-p.pelvicYaw*.5,-p.lean*.4);
   for(const side of ['right','left']){
     const s=p[side],sign=side==='right'?-1:1,leg=legs[side],a=V(s.x,s.y,s.z),hip=V(...s.hip),k=V(...s.knee);
     orient(leg.thigh,hip,k);orient(leg.shin,k,a);leg.knee.position.copy(k);
     leg.foot.position.copy(a);leg.foot.rotation.set(s.pitch,0,s.roll);
     // Place the visible outsole at the model clearance above the track.
     // Ankle and knee landmarks stay on the original IK solution.
     const m=leg.foot.matrix.makeRotationFromQuaternion(leg.foot.quaternion).elements;
     let bottom=Infinity;
     for(const point of leg.outline)bottom=Math.min(bottom,m[1]*point.x-m[5]*.063+m[9]*point.y);
     leg.foot.position.y=.004+Math.max(0,s.soleClearance-.007)-bottom;
     leg.shin.material=s.affected?orange:light;
     leg.knee.material=leg.toe.material=s.affected?orange:blue;
     const detail=s.affected&&c.mode==='detail'?c.detail:null;
     const elevation=(detail?.shoulderRaise??0)*.00037;
     const arm=arms[side],shoulder=bodyPoint(sign*.21,.398+elevation);
     arm.band.material=s.affected?orange:light;
     let elbow,hand;
     if(c.cane&&p.cane.side===side){
       const tip=V(p.cane.x,p.cane.y,p.cane.z);
       // Keep a rigid cane and incline it toward the shoulder when needed.
       const axis=shoulder.clone().sub(tip);
       const span=axis.length(),tilt=axis.angleTo(up);
       const allowed=Math.acos(THREE.MathUtils.clamp(
         (span*span+caneLength*caneLength-.555**2)/(2*span*caneLength),-1,1));
       const rotation=new THREE.Quaternion().setFromUnitVectors(up,axis.normalize());
       cane.quaternion.identity().slerp(rotation,tilt>0?Math.max(0,1-allowed/tilt):0);
       hand=V(0,caneLength,0).applyQuaternion(cane.quaternion).add(tip);
       elbow=V(...caneElbowBetween(shoulder.toArray(),hand.toArray()));
     }else{
       // The ipsilateral arm is behind at foot contact, on either side.
       const swing=-Math.cos(2*Math.PI*s.phase)*(s.affected?.11:.32);
       const flexion=s.affected ? .57+(detail?.elbowBend??0)*.011 : .29;
       elbow=shoulder.clone().add(V(sign*.016,-Math.cos(swing),Math.sin(swing)).setLength(.29));
       hand=elbow.clone().add(V(sign*.01,-Math.cos(swing+flexion),Math.sin(swing+flexion)).setLength(.28));
     }
     orient(arm.upper,shoulder,elbow);orient(arm.lower,elbow,hand);
     arm.elbow.position.copy(elbow);arm.hand.position.copy(hand);
     arm.hand.rotation.x=c.cane&&p.cane.side===side?1.35:0;
   }
   cane.visible=c.cane;cane.position.set(p.cane.x,p.cane.y,p.cane.z);
 }
 return {update,meshes};
}
export function createScene(canvas,config){
 const scene=new THREE.Scene();scene.background=new THREE.Color('#dcebf5');scene.fog=new THREE.Fog('#dcebf5',4,20);
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
 scene.add(new THREE.HemisphereLight('#e8f4ff','#74835b',2.2));
 const sun=new THREE.DirectionalLight('#fff5e6',2.8);sun.position.set(-4,7,4);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-4;sun.shadow.camera.right=4;sun.shadow.camera.top=4;sun.shadow.camera.bottom=-4;sun.shadow.camera.near=.1;sun.shadow.camera.far=20;sun.shadow.bias=-.0007;sun.shadow.normalBias=.015;scene.add(sun);scene.add(sun.target);
 const camera=new THREE.PerspectiveCamera(39,1,.05,180),controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.09;controls.enablePan=false;controls.minDistance=1.1;controls.maxDistance=9;controls.minPolarAngle=.06;controls.maxPolarAngle=Math.PI*.495;controls.target.set(0,.9,0);camera.position.set(1.79,1.52,2.81);controls.update();
 const world=new THREE.Group();scene.add(world);let ground=config.ground;
 function plane(width,length,z,color,yOffset=0){const g=new THREE.PlaneGeometry(width,length,1,60);g.rotateX(-Math.PI/2);const pos=g.attributes.position;for(let i=0;i<pos.count;i++){const zz=pos.getZ(i)+z;pos.setY(i,groundAt(zz,ground)+yOffset);pos.setZ(i,zz);}g.computeVertexNormals();const m=new THREE.Mesh(g,material(color));m.receiveShadow=true;world.add(m);return m;}
 function label(text,z){const c=document.createElement('canvas');c.width=256;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.font='bold 60px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,128,64);const t=new THREE.CanvasTexture(c);const m=new THREE.Mesh(new THREE.PlaneGeometry(.55,.275),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(.95,groundAt(z,ground)+.009,z);world.add(m);}
 function buildGround(){
   while(world.children.length){const m=world.children[0];world.remove(m);m.geometry?.dispose();if(m.material){m.material.map?.dispose();m.material.dispose();}}
   plane(200,240,35,'#b1c9ca',-.006);plane(3.2,46,15,'#8299ae',.001);plane(.045,46,15,'#e0e6df',.006).position.x=-1.42;plane(.045,46,15,'#e0e6df',.006).position.x=1.42;
   for(let z=0;z<=20;z+=5){plane(2.8,.035,z,'#cfdad8',.008);label(z===20?'GOAL':`${z} m`,z+.35);}
   // Faint, regular surface detail supports depth perception; no photo-dependent art.
   const detailG=new THREE.BufferGeometry(),points=[];let seed=97;const rand=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646;};
   for(let i=0;i<2400;i++){const x=(rand()-.5)*2.75,z=rand()*40-5;points.push(x,groundAt(z,ground)+.004,z);}
   detailG.setAttribute('position',new THREE.Float32BufferAttribute(points,3));const dot=new THREE.Points(detailG,new THREE.PointsMaterial({color:'#aab6bc',size:.013,transparent:true,opacity:.36}));world.add(dot);
 }
 buildGround();const avatar=buildAvatar(scene);let previousZ=0,lastConfig,lastCycles,dirty=true;
 controls.addEventListener("change",()=>{dirty=true;});
 const ro=new ResizeObserver(()=>{dirty=true;const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();});ro.observe(canvas);
 const w=canvas.clientWidth||800,h=canvas.clientHeight||500;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 // World-space ankle path for the selected stride. No recorded user data.
 const trace=new THREE.InstancedMesh(new THREE.SphereGeometry(.009,10,8),
   new THREE.MeshBasicMaterial({color:'#a83908',depthTest:false,transparent:true,opacity:.85}),25);
 trace.frustumCulled=false;trace.renderOrder=2;trace.visible=false;scene.add(trace);
 let traceConfig,traceStart;
 function updateTrace(c,cycles){
   const start=Math.floor(cycles);
   if(!trace.visible || (traceConfig===c && traceStart===start))return;
   traceConfig=c;traceStart=start;
   const off=timingFor(c).affected;
   const matrix=new THREE.Matrix4();
   for(let i=0;i<trace.count;i++){
     const ankle=samplePose(c,start+off+(1-off)*i/(trace.count-1))[c.side];
     trace.setMatrixAt(i,matrix.makeTranslation(ankle.x,ankle.y,ankle.z));
   }
   trace.instanceMatrix.needsUpdate=true;
 }
 function showTrace(visible){
   trace.visible=visible;dirty=true;
   if(lastConfig)updateTrace(lastConfig,lastCycles);
 }
 let pose;
 function render(c,cycles){
   if(lastConfig===c && lastCycles===cycles){
     controls.update();
     if(dirty){renderer.render(scene,camera);dirty=false;}
     return pose;
   }
   lastConfig=c;lastCycles=cycles;updateTrace(c,cycles);
   const p=pose=samplePose(c,cycles),distance=p.distance;avatar.update(p,c);const dz=distance-previousZ;camera.position.z+=dz;controls.target.z+=dz;previousZ=distance;sun.position.set(-4,7,distance+4);sun.target.position.set(0,0,distance);controls.update();renderer.render(scene,camera);dirty=false;return p;}
 function view(name,c,distance){const base=groundAt(distance,c.ground),looks={angle:[1.79,1.52,2.81],side:[(c.side==='right'?-3.32:3.32),1.14,0],front:[0,1.28,3.4],back:[0,1.28,-3.4],feet:[(c.side==='right'?-.99:.99),.56,1.35]};const a=looks[name]||looks.angle;controls.target.set(0,base+(name==='feet'?.30:.90),distance);camera.position.set(a[0],base+a[1],distance+a[2]);controls.update();}
 function zoom(factor){const offset=camera.position.clone().sub(controls.target);offset.multiplyScalar(factor);offset.setLength(THREE.MathUtils.clamp(offset.length(),controls.minDistance,controls.maxDistance));camera.position.copy(controls.target).add(offset);controls.update();}
 return {render,view,zoom,showTrace,controls,dispose(){ro.disconnect();controls.dispose();renderer.dispose();}};
}
