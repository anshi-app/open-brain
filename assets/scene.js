import * as T from './three.js';

const TAU = 2 * Math.PI;
const orange = 0xff5007;
const v = (...args) => new T.Vector3(...args);
const mix = (a,b,t) => a + (b-a)*t;
const smooth = t => t*t*(3-2*t);
const basic = color => new T.MeshBasicMaterial({color});
function line(points,color,opacity=1,segments=false,dash=0) {
  const geo = new T.BufferGeometry().setFromPoints(points);
  const opts = {color,opacity,transparent:true,depthWrite:false};
  const mat = dash ? new T.LineDashedMaterial({...opts,dashSize:dash,gapSize:dash*1.6}) : new T.LineBasicMaterial(opts);
  const object = segments ? new T.LineSegments(geo,mat) : new T.Line(geo,mat);
  if (dash) object.computeLineDistances();
  return object;
}
function ring(radius) {
  return Array.from({length:193},(_,i) => v(Math.cos(i*TAU/192)*radius,Math.sin(i*TAU/192)*radius,0));
}
function ball(r,mat) { return new T.Mesh(new T.SphereGeometry(r,20,14),mat); }

// One batched shell. Each tile has its own bevel, edge clearance and printed traces.
function shell() {
  const source = new T.IcosahedronGeometry(1,2);
  const pos = source.attributes.position;
  const vertices = [], normals = [], finish = [];
  function triangle(a,b,c,type) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const p of [a,b,c]) {
      vertices.push(p.x,p.y,p.z);
      normals.push(n.x,n.y,n.z);
      finish.push(type);
    }
  }
  for (let i=0;i<pos.count;i+=3) {
    const id = i/3;
    const face = [0,1,2].map(j => v().fromBufferAttribute(pos,i+j));
    const center = face.reduce((a,p) => a.add(p),v()).multiplyScalar(1/3);
    const rand = Math.abs(Math.sin(id*78.233+3.4));
    const height = 1+(id%17===5 ? .09 : .027*rand);
    const inset = (scale,z) => face.map(p => center.clone().lerp(p,scale).multiplyScalar(z));
    const cap = inset(.89,height);
    const rim = inset(.93,height-.008);
    const base = inset(.90,height-.087);
    const type = id%31===3 ? 3 : id%7===0 || id%13===2 ? 1 : rand*.34;
    triangle(...cap,type);
    for (let j=0;j<3;j++) {
      const k = (j+1)%3;
      triangle(cap[j],rim[j],rim[k],.04);
      triangle(cap[j],rim[k],cap[k],.04);
      triangle(rim[j],base[j],base[k],1);
      triangle(rim[j],base[k],rim[k],1);
    }
    const point = (x,y) => cap[0].clone().lerp(cap[1],x).lerp(cap[2],y).multiplyScalar(1.001);
    function print(x,y,w,h,ink) {
      const a = point(x,y), b = point(x+w,y), c = point(x+w,y+h), d = point(x,y+h);
      triangle(a,b,c,ink); triangle(a,c,d,ink);
    }
    if (id%3===0) {
      for (let j=0;j<6;j++) print(.17+j*.034,.1,.015,j%2 ? .038 : .07,id%4===0 ? 3 : 1);
    }
    if (id%4===1) print(.15,.084,.65,.012,1);
    if (id%5===1) print(.46,.44,.08,.055,3);
  }
  source.dispose();
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('finish',new T.Float32BufferAttribute(finish,1));
  // Analytic studio reflections keep the metallic facets legible without HDR textures.
  const mat = new T.ShaderMaterial({
    vertexShader:`attribute float finish; varying float f; varying vec3 n;
      void main(){f=finish;n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float f; varying vec3 n;
      void main(){
        vec3 N=normalize(n); vec3 R=reflect(vec3(0.,0.,-1.),N);
        float hemi=clamp(.46+.56*N.y-.36*N.x+.16*N.z,0.,1.);
        float strip=smoothstep(.15,.23,R.y-.24*R.x)*(1.-smoothstep(.56,.6,R.y-.24*R.x));
        float edge=pow(1.-max(N.z,0.),3.);
        float light=.23+.63*hemi+.24*strip+.14*edge+.10*R.x-.25*f;
        vec3 col=vec3(.98,1.,1.03)*light;
        if(f>.8)col=vec3(.035,.047,.069)+vec3(.09*hemi+.14*strip+.25*edge);
        if(f>2.)col=vec3(1.,.19+.18*hemi,.015)+.09*strip;
        gl_FragColor=vec4(col,1.);
      }`
  });
  return new T.Mesh(geo,mat);
}

function core() {
  const group = new T.Group();
  const scaffold = new T.IcosahedronGeometry(1.085,1);
  group.add(new T.Mesh(new T.IcosahedronGeometry(.93,3),basic(0xff600d)),shell());
  group.add(new T.LineSegments(new T.EdgesGeometry(scaffold,1),new T.LineBasicMaterial({color:0x172434,transparent:true,opacity:.58})));
  const pins = new T.Points(scaffold,new T.PointsMaterial({color:0x181a21,size:3,sizeAttenuation:false}));
  group.add(pins);
  return group;
}

function orbit(radius,tilt,angle,accent) {
  const node = new T.Group();
  node.rotation.order = 'ZXY';
  node.rotation.set(tilt,0,angle);
  const rim = new T.Mesh(new T.TorusGeometry(radius,.004,6,224),basic(accent ? orange : 0x1e2630));
  const glow = new T.Mesh(new T.TorusGeometry(radius,.014,6,224),new T.MeshBasicMaterial({color:orange,transparent:true,opacity:.12,depthWrite:false}));
  const bead = ball(.042,basic(accent ? orange : 0x21242a));
  node.add(rim,line(ring(radius+.055),accent ? orange : 0x171d27,.76,false,.021),bead);
  if (accent) node.add(glow);
  const ticks = [];
  for (let i=0;i<180;i++) {
    const axis = v(Math.cos(i*TAU/180),Math.sin(i*TAU/180),0);
    ticks.push(axis.clone().multiplyScalar(radius-.01),axis.multiplyScalar(radius+(i%10 ? .018 : .055)));
  }
  node.add(line(ticks,accent ? orange : 0x151922,.7,true));
  return {node,move(t) {
    const a = (accent ? -.65 : .78) + t*(accent ? .34 : -.25);
    bead.position.set(radius*Math.cos(a),radius*Math.sin(a),0);
    node.rotation.x = tilt+.07*Math.sin(t*.32+angle);
  }};
}

function network() {
  const group = new T.Group();
  const agents = [];
  const points = [];
  for (let i=0;i<7;i++) {
    const a = TAU*i/7+.1;
    const end = v(1.1*Math.cos(a),1.1*Math.sin(a),0);
    const color = i%3 ? 0x1d2936 : 0x079bd9;
    const knot = new T.Mesh(new T.IcosahedronGeometry(.12,0),new T.MeshPhongMaterial({color,flatShading:true}));
    knot.position.copy(end);
    const pulse = ball(.025,basic(i%2 ? 0x159ddb : orange));
    group.add(knot,pulse,line([v(),end],color,.8));
    points.push(end);
    agents.push({pulse,knot,end});
  }
  group.add(line([...points,points[0]],0x344758,.52,false,.02),line(ring(.55),0x477080,.48),line(ring(1.27),0x477080,.35));
  return {group,move(t) {
    group.rotation.z = t*.065;
    agents.forEach(({pulse,knot,end},i) => {
      pulse.position.copy(end).multiplyScalar((t*.31+i*.23)%1);
      knot.rotation.set(t*.5,i+t*.24,0);
    });
  }};
}

function depth() {
  const group = new T.Group();
  const lattice = [];
  for (let i=0;i<36;i++) {
    const a = i*TAU/36;
    const x = Math.cos(a), y = Math.sin(a);
    lattice.push(v(x*.16,y*.16,0),v(x*2,y*2,0));
  }
  group.add(line(lattice,0x5896ae,.33,true));
  for (let i=0;i<13;i++) {
    const loop = [];
    for (let j=0;j<=6;j++) loop.push(v(Math.cos(j*TAU/6),Math.sin(j*TAU/6),0));
    group.add(line(loop,i%5===1 ? orange : 0x6ba1b8,.34));
  }
  return {group,move(t) {
    group.rotation.z = t*.045;
    group.children.slice(1).forEach((loop,i) => {
      const phase = (i/13 + t*.039)%1;
      loop.scale.setScalar(.16+phase*phase*1.85);
      loop.rotation.z = phase*.7;
      loop.material.opacity = .42*Math.sin(Math.PI*phase);
    });
  }};
}

export function init(canvas,handle,control,icon) {
  const context = canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if (!context) return null;
  const renderer = new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,.1,8000);
  camera.position.z = 3500;
  const light = new T.DirectionalLight(0xffffff,2.3);
  light.position.set(-4,6,3);
  const rig = new T.Group(), globe = core(), net = network(), tunnel = depth();
  const paths = [orbit(1.58,1.22,.41,true),orbit(1.47,1.19,-.76,false)];
  const halo = line(ring(1.25),0x263340,.36,false,.017);
  rig.add(globe,net.group,halo,...paths.map(p => p.node));
  scene.add(rig,tunnel.group,light,new T.AmbientLight(0xffffff,1.4));
  const dust = [];
  for (let i=0;i<1200;i++) {
    const a = Math.random()*TAU, r = 1+Math.random()**2*1.1;
    dust.push(v(Math.cos(a)*r,Math.sin(a)*r,Math.random()-.5));
  }
  const particles = new T.Points(new T.BufferGeometry().setFromPoints(dust),new T.PointsMaterial({size:1.6,sizeAttenuation:false,color:0x26364a,transparent:true,opacity:.56,depthWrite:false}));
  rig.add(particles);
  const frames = new T.Group();
  const box = new T.EdgesGeometry(new T.BoxGeometry(1,1,1));
  const wire = new T.LineBasicMaterial({color:0x293747,transparent:true,opacity:.08});
  for (let i=0;i<15;i++) {
    const tile = new T.LineSegments(box,wire);
    tile.position.set((i%5-2)*.55,(Math.floor(i/5)-1)*.66,0);
    tile.scale.setScalar(.15+i%4*.075);
    frames.add(tile);
  }
  scene.add(frames);
  let w,h,size,x,y,state,raf,t=0,last=0,paused=false,stopped=false;
  let drag,rot=0,tilt=0,mx=0,my=0,sx=0,sy=0;
  const output = handle.querySelector('output');
  const events = new AbortController();
  const listen = (target,name,fn) => target.addEventListener(name,fn,{signal:events.signal});
  function request() {
    if (!raf && !stopped && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function position(next) {
    state = next;
    if (w !== innerWidth || h !== innerHeight) {
      w = innerWidth; h = innerHeight;
      renderer.setSize(w,h,false);
      Object.assign(camera,{left:-w/2,right:w/2,top:h/2,bottom:-h/2});
      camera.updateProjectionMatrix();
      particles.geometry.setDrawRange(0,w < 740 ? 320 : dust.length);
      frames.scale.setScalar(Math.max(w,h)*.5);
      tunnel.group.scale.setScalar(Math.max(w,h)*.55);
    }
    const rect = handle.getBoundingClientRect();
    size = rect.width;
    x = rect.left+size/2-w/2;
    y = h/2-(rect.top+scrollY+rect.height/2);
    if (w<=910) y+=scrollY;
    document.querySelector('#shadow').style.top = `${h/2-y+size*.46}px`;
    request();
  }
  function draw(now) {
    raf = null;
    if (!state || stopped) return;
    const elapsed = Math.min(.05,(now-last)/1000);
    last = now;
    const {unfold,drift,night,read,topology} = state;
    const compact = w<=910;
    const u = smooth(unfold), fade = 1-smooth(drift);
    const travel = compact ? smooth(Math.min(1,Math.max(0,(unfold-.50)*3))) : u;
    if (!paused && !drag) t+=elapsed;
    if (!paused) { sx = mix(sx,mx,.075); sy = mix(sy,my,.075); }
    const radius = mix(size*.359,Math.min(w<=910 ? h*.14 : w*.139,h*.26,w*.28),u);
    rig.position.set(mix(x,topology.left+topology.width/2-w/2,travel),mix(y,h/2-topology.top-topology.height/2,travel)+Math.sin(t*.76)*5*(1-u),0);
    rig.scale.setScalar(radius*fade*(compact ? Math.abs(2*travel-1) : 1));
    rig.visible = fade>.001 && rig.scale.x>.1;
    globe.scale.setScalar(1-u*.69);
    const spin = t*.095+.38+sx*.31+rot;
    globe.rotation.set(.22+sy*.24+tilt+u*1.6,spin+u*2,.14+sx*.07);
    const degrees = Math.round(spin/TAU*360);
    const label = `${String((degrees%360+360)%360).padStart(3,'0')}°`;
    if (output.value !== label) output.value = label;
    halo.visible = u<.75;
    particles.rotation.z = t*.035;
    particles.material.opacity = .58-u*.52;
    for (const p of paths) {
      p.node.scale.setScalar(1-u*.77);
      p.node.visible = u<.95;
      p.move(t);
    }
    net.group.visible = u>.01;
    net.group.scale.setScalar(u);
    net.move(t);
    frames.visible = drift>0 && night<1;
    wire.opacity = drift*(1-night)*.098;
    if (frames.visible) frames.children.forEach((item,i) => item.rotation.set(t*.045+i,t*.07+i*.2,i*.3));
    tunnel.group.visible = night>0 && read<1;
    tunnel.group.position.set(w*.22,0,0);
    tunnel.group.scale.setScalar(Math.max(w,h)*.55*(1-.6*read)*night);
    if (tunnel.group.visible) tunnel.move(t);
    renderer.render(scene,camera);
    if (!paused && read<1) request();
  }
  listen(window,'pointermove',e => {
    if (paused || !state || state.unfold>=1) return;
    mx = e.clientX/w-.5; my = e.clientY/h-.5;
  });
  listen(handle,'pointerdown',e => {
    drag = {x:e.clientX,y:e.clientY,rot,tilt};
    handle.setPointerCapture(e.pointerId);
  });
  listen(handle,'pointermove',e => {
    if (!drag) return;
    rot = drag.rot + (e.clientX-drag.x)*.012;
    tilt = drag.tilt + (e.clientY-drag.y)*.012;
    request();
  });
  listen(handle,'lostpointercapture',() => { drag=null; });
  listen(document,'visibilitychange',request);
  listen(control,'click',() => {
    paused = !paused;
    control.replaceChildren(icon(paused ? 'play' : 'pause'));
    control.title = paused ? '继续动画' : '暂停动画';
    control.setAttribute('aria-label',control.title);
    request();
  });
  function dispose() {
    stopped = true;
    events.abort();
    cancelAnimationFrame(raf);
    document.body.classList.remove('webgl');
    control.hidden = true;
    scene.traverse(o => {o.geometry?.dispose(); o.material?.dispose();});
    renderer.dispose();
  }
  listen(canvas,'webglcontextlost',dispose);
  control.replaceChildren(icon('pause'));
  control.title = '暂停动画';
  control.setAttribute('aria-label',control.title);
  document.body.classList.add('webgl');
  control.hidden = false;
  return {position,dispose};
}
