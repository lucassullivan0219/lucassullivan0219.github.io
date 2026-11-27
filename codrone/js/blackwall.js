/* Copied from the PDK lab guide (button-preview/blackwall.js, v8) 2026-11-27; the only change: the 2D loop and its resize listener stop when the canvas is removed from the page (hover use).
   Blackwall effects, v6 cloth (2026-11-27: bigger softer points, less white, jittering blue-violet misregistration); v5 (2026-11-26 23:57; v4 2026-11-26 23:40), after Lucas's description, his 6 screenshots
   (zettelkasten/media/BCI-20261126-2255-blackwall-ref-*.png) and his notes on v3:
   - cyberspace (cloth, wall, floor): a warped cloth of light points on a grid that only jitters,
     plus a second, irregular group (2x the grid of v4) riding one shared flow field, arcing out along the
     surface normal with short motion streaks.
   - real world (crystal): bismuth-like stepped stacks of boxes, wireframe, fading in and out;
     the larger boxes have one light-blocking black face, the one facing the viewer; slow fade.
   - lock-on (lock): dense small rectangles drifting up fast, soft, with a gradient.
   Colours sampled from the screenshots (crimson / magenta, hue 330-345; real world red, hue 0).
   Speed: everything is drawn in a few batched paths per frame (points grouped by brightness),
   sprites for the rectangles and one pattern fill for the grain, so the look is unchanged
   but the cost per frame is a small fraction of v3. Half resolution + upscale gives the soft
   edges. Pauses off-screen; one still frame under prefers-reduced-motion. */
(function(){
  var REDUCE=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SCALE=0.5, LEVELS=8;

  function rnd(i){var x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)}

  // grain: an alpha-noise tile used as a pattern; destination-out makes holes in the light only
  var GRAIN=(function(){var c=document.createElement('canvas');c.width=c.height=128;var g=c.getContext('2d'),d=g.createImageData(128,128);
    for(var i=0;i<d.data.length;i+=4){d.data[i+3]=Math.pow(Math.random(),1.6)*255|0}g.putImageData(d,0,0);return c})();

  /* ---------- WebGL cloth (v5): the whole surface is computed in the vertex shader ----------
     Grid: ribbed. Along the rib (b: vertical on a wall, into the distance on a floor) the points are
     8x denser than v4, across the ribs (a) 2x denser; they only jitter along the normal.
     Free group: twice as many as v4, scattered at random, but all ride one shared flow field: each
     point follows the field's direction across the surface and arcs out along the normal and back,
     like filings on field lines, so neighbours move together. Point buffers are static; each frame
     only sets uniforms (no per-point JavaScript). */
  var VS='attribute vec4 g;attribute vec2 x;uniform vec2 res;uniform vec2 wh;uniform float k,off,offy,sm,sz,t,mode,core,gap;'+
    'uniform float plane,A,th,x0,z0,amax,bmax,yaw,pitch,f,camH,camD,cx,cyy,near,sx,kz,base,mask,flowL,fang,gridA,freeA;varying float va;'+
    'float disp(float a,float b){return A*(sin(a*.045+t*.9)*.55+sin(b*.06-t*.7+a*.012)*.45+sin((a+b)*.021+t*1.3)*.5+sin(a*.11-b*.05+t*1.7)*.18);}'+
    'bool place(float a,float b,float e,out vec3 o){o=vec3(0.);float d=disp(a,b),da=disp(a+1.,b)-d,db=disp(a,b+1.)-d;'+
      'if(plane>1.5){float j=b/bmax;o=vec3(wh.x*.5+a*sx,wh.y*(.12+.8*j)-(d+e)*kz,.55+.45*j);return true;}'+
      'vec3 X,N;if(plane>.5){float c=cos(th),s=sin(th),aa=a+amax+4.;X=vec3(x0+aa*c+d*s,b-bmax*.5,z0+aa*s-d*c);N=vec3(s-da*c,-db,-c-da*s);}'+
      'else{X=vec3(a,d,b);N=vec3(-da,1.,-db);}X+=normalize(N)*e;'+
      'float cy=cos(yaw),sy=sin(yaw),pc=cos(pitch),ps=sin(pitch);'+
      'float X2=X.x*cy+X.z*sy,Z1=-X.x*sy+X.z*cy+camD,Y1=X.y-camH,Y2=Y1*pc+Z1*ps,Z2=-Y1*ps+Z1*pc;'+
      'if(Z2<4.)return false;o=vec3(wh.x*cx+f*X2/Z2,wh.y*cyy-f*Y2/Z2,near/Z2);return true;}'+
    'void main(){float a=g.x,b=g.y,e,al,hot=0.;'+
      'if(mode<.5){e=sin(t*g.w+g.z)*gap*.12;al=gridA;}'+
      'else{float tt=t-x.y*.02,s=fract(tt*g.w+g.z);'+
        'float an=1.3*sin(a*.012+t*.12)+.9*sin(b*.017-t*.09)+fang;'+
        'a+=cos(an)*(s-.5)*flowL;b+=sin(an)*(s-.5)*flowL;'+
        'float arc=sin(3.14159*s);e=x.x*arc*arc;al=freeA*arc*(1.-.4*x.y);hot=step(.8,arc);}'+
      'vec3 P;bool ok=place(a,b,e,P);float u=P.x/wh.x,fd=1.;'+
      'if(mask>1.5)fd=pow(clamp(u,0.,1.),1.4);else if(mask>.5)fd=.15+.85*pow(abs(u-.5)*2.,1.2);'+
      'al*=fd*min(1.,base+.9*min(1.,P.z));if(core>.5)al*=hot;'+
      'if(!ok||al<.01){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;va=0.;return;}'+
      'vec2 p=(P.xy*k+vec2(off,offy)*k)/res*2.-1.;gl_Position=vec4(p.x,-p.y,0.,1.);'+
      'gl_PointSize=max(1.,sz*k*sm*(core>.5?.6:1.));va=al;}';
  var FS='precision mediump float;varying float va;uniform vec3 col;uniform float tf;uniform float grain;'+
    'void main(){vec2 c=gl_PointCoord-0.5;c.x*=1.8;float r2=dot(c,c)*4.0;if(r2>1.0)discard;float f=exp(-r2*4.0);'+
    'float n=fract(sin(dot(gl_FragCoord.xy+vec2(tf*61.0,tf*17.0),vec2(12.9898,78.233)))*43758.5453);'+
    'float a=va*f*mix(1.0,n,grain);gl_FragColor=vec4(col*a,a);}';
  var UN=['res','wh','k','off','offy','sm','sz','t','mode','core','gap','plane','A','th','x0','z0','amax','bmax','yaw','pitch','f','camH','camD','cx','cyy','near','sx','kz','base','mask','flowL','fang','gridA','freeA','col','grain','tf'];
  function glInit(cv){var gl=cv.getContext('webgl',{premultipliedAlpha:true,alpha:true,antialias:false,preserveDrawingBuffer:false});if(!gl)return null;
    function sh(type,src){var o=gl.createShader(type);gl.shaderSource(o,src);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o}
    var pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);
    var U={};UN.forEach(function(n){U[n]=gl.getUniformLocation(pr,n)});
    var lg=gl.getAttribLocation(pr,'g'),lx=gl.getAttribLocation(pr,'x');gl.enableVertexAttribArray(lg);gl.enableVertexAttribArray(lx);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);var MX=gl.getExtension('EXT_blend_minmax');
    return {gl:gl,U:U,
      buffer:function(arr){var b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);return {b:b,n:arr.length/6}},
      clear:function(W,H){gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform2f(U.res,W,H)},
      set:function(n,v){if(v.length)gl['uniform'+v.length+'f'](U[n],v[0],v[1],v[2]);else gl.uniform1f(U[n],v)},
      draw:function(B,mode,core,rgb,amul,dx,sizeMul,dy,add){if(!B||!B.n)return;gl.blendEquation(add||!MX?gl.FUNC_ADD:MX.MAX_EXT);gl.bindBuffer(gl.ARRAY_BUFFER,B.b);
        gl.vertexAttribPointer(lg,4,gl.FLOAT,false,24,0);gl.vertexAttribPointer(lx,2,gl.FLOAT,false,24,16);
        gl.uniform1f(U.mode,mode);gl.uniform1f(U.core,core);gl.uniform3f(U.col,rgb[0]/255*amul,rgb[1]/255*amul,rgb[2]/255*amul);
        gl.uniform1f(U.off,dx);gl.uniform1f(U.offy,dy||0);gl.uniform1f(U.sm,sizeMul);gl.drawArrays(gl.POINTS,0,B.n)}}}

  // static point data for one canvas size: grid (a,b,phase,speed,0,0) and free (a,b,phase,rate,amp,lag) x3 for the streak
  function clothData(w,h,o){var gap=o.gap||4,cols=o.cols||Math.ceil(w/gap*1.6),rows=o.rows||26,amax=cols/2*gap,bmax=(rows-1)*gap;
    var RA=2,RB=8,na=cols*RA,nb=(rows-1)*RB+1,G=new Float32Array(na*nb*6),i,j,n=0;
    for(j=0;j<nb;j++)for(i=0;i<na;i++,n++){var q=n*6;G[q]=-amax+i*gap/RA;G[q+1]=j*gap/RB;G[q+2]=rnd(n+9)*6.283;G[q+3]=1+rnd(n+3)*1.5}
    var nf=2*rows*cols,F=new Float32Array(nf*3*6),R=o.rate||.45;
    for(n=0;n<nf;n++){var m=n+70000,fa=(rnd(m)*2-1)*amax,fb=rnd(m+1)*bmax,ph=rnd(m+2),rt=R*(.85+.3*rnd(m+3)),amp=(1.5+rnd(m+4)*3)*gap;
      for(var l=0;l<3;l++){var q2=(n*3+l)*6;F[q2]=fa;F[q2+1]=fb;F[q2+2]=ph;F[q2+3]=rt;F[q2+4]=amp;F[q2+5]=l*.5}}
    return {G:G,F:F,gap:gap,amax:amax,bmax:bmax}}

  function setupGL(cv,kind,opt,GL){
    var W=0,H=0,w=0,h=0,k=1,vis=true,D=null,BG=null,BF=null,gl=GL.gl;
    function size(){var dpr=Math.min(window.devicePixelRatio||1,2);W=cv.clientWidth;H=cv.clientHeight;if(!W||!H)return;
      cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);w=Math.max(1,Math.round(W*SCALE));h=Math.max(1,Math.round(H*SCALE));k=cv.width/w;
      if(BG)gl.deleteBuffer(BG.b);if(BF)gl.deleteBuffer(BF.b);D=clothData(w,h,opt);BG=GL.buffer(D.G);BF=GL.buffer(D.F)}
    function frame(t){if(!W)return;t/=1000;var o=opt,S=GL.set;GL.clear(cv.width,cv.height);
      S('wh',[w,h]);S('k',k);S('t',t);S('tf',t%100);S('gap',D.gap);S('amax',D.amax);S('bmax',D.bmax);S('grain',o.grain==null?.55:o.grain);
      S('plane',o.plane==='strip'?2:o.plane==='wall'?1:0);S('A',o.A||9);S('th',o.th||.35);S('x0',o.x0||-60);S('z0',o.z0||30);
      S('yaw',o.yaw||0);S('pitch',o.pitch||0);S('f',o.f||h*1.6);S('camH',o.camH||0);S('camD',o.camD||0);S('cx',o.cx||.5);S('cyy',o.cyy||.5);
      S('near',o.near||120);S('sx',o.sx||1);S('kz',o.k||.5);S('base',o.base||.3);S('mask',o.mask==='edges'?1:o.mask==='right'?2:0);
      S('flowL',(o.flow||14)*D.gap);S('fang',o.fang||0);S('gridA',o.gridA||.3);S('freeA',o.freeA||1);
      // v6: bigger, softer points, less white core; the blue-violet copy is offset and jitters (misregistration)
      var rr=o.r||1,J=jit(t),jx=-rr*(1.8+J[0]*2.4),jy=rr*J[1]*1.6;S('sz',rr*(o.gsz||3.8));
      // v8 colour (Lucas 01:03 「顏色沒那麼飽滿，應該要更暗一些」): matched to the median of the bright pixels of
      // references 2 and 4 (R:G:B about 1 : .28 : .33, saturation ~.6), dimmer overall.
      // v7 colour (Lucas 00:39 "你自己看色差"): v6 added red and violet together, so dense areas turned pink.
      // Now the red body uses MAX blending (overlaps stay red, they do not add up to pink/white);
      // the blue misregistration copy is also MAX-blended, offset to one side like the reference;
      // a faint, wide additive red pass gives back some glow without changing the hue.
      GL.draw(BG,0,0,[205,56,68],1.45,0,1);GL.draw(BG,0,0,[40,45,255],.38,jx,1.15,jy);GL.draw(BG,0,0,[205,56,68],.09,0,2.2,0,1);
      S('sz',rr*6);
      GL.draw(BF,1,0,[205,56,68],1.45,0,1);GL.draw(BF,1,1,[232,96,108],1.0,0,1);GL.draw(BF,1,0,[40,45,255],.38,jx,1.15,jy);GL.draw(BF,1,0,[205,56,68],.09,0,2.2,0,1)}
    // misregistration: mostly a small steady offset, now and then a sharp jump for a few frames
    function jit(t){var q=Math.floor(t*14),h=rnd(q*7.13),h2=rnd(q*3.71+5);return h>.82?[h2*2-1+(h-.82)*8,rnd(q+9)*2-1]:[Math.sin(t*9)*.15,Math.sin(t*6.1)*.1]}
    function onResize(){if(!cv.isConnected){window.removeEventListener('resize',onResize);return}size();frame(performance.now())}size();window.addEventListener('resize',onResize);
    if(window.IntersectionObserver)new IntersectionObserver(function(es){vis=es[0].isIntersecting}).observe(cv);
    frame(2600);
    if(REDUCE)return;
    var last=0;(function loop(t){if(!cv.isConnected)return;requestAnimationFrame(loop);if(!vis||document.hidden||t-last<33)return;last=t;frame(t)})(0);
  }

  function setup(cv,kind,opt){
    var out=cv.getContext('2d'),off=document.createElement('canvas'),g=off.getContext('2d'),W=0,H=0,w=0,h=0,vis=true,st={},pat=null;
    function size(){var dpr=Math.min(window.devicePixelRatio||1,2);W=cv.clientWidth;H=cv.clientHeight;if(!W||!H)return;
      cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);w=Math.max(1,Math.round(W*SCALE));h=Math.max(1,Math.round(H*SCALE));
      off.width=w;off.height=h;st={};kind.init(st,w,h,opt);pat=out.createPattern(GRAIN,'repeat')}
    function frame(t){if(!W)return;
      g.globalCompositeOperation='source-over';g.clearRect(0,0,w,h);g.globalCompositeOperation='lighter';
      kind.frame(g,st,w,h,t/1000,opt);
      out.setTransform(1,0,0,1,0,0);out.globalCompositeOperation='source-over';out.clearRect(0,0,cv.width,cv.height);
      out.imageSmoothingEnabled=true;out.imageSmoothingQuality='low';out.drawImage(off,0,0,cv.width,cv.height);
      out.globalCompositeOperation='destination-out';out.globalAlpha=opt.grain==null?.55:opt.grain;
      var ox=Math.random()*128|0,oy=Math.random()*128|0;out.translate(-ox,-oy);out.fillStyle=pat;out.fillRect(ox,oy,cv.width,cv.height);
      out.setTransform(1,0,0,1,0,0);out.globalAlpha=1;out.globalCompositeOperation='source-over'}
    size();window.addEventListener('resize',function(){size();frame(performance.now())});
    if(window.IntersectionObserver)new IntersectionObserver(function(es){vis=es[0].isIntersecting}).observe(cv);
    frame(2600);
    if(REDUCE)return;
    var last=0;(function loop(t){requestAnimationFrame(loop);if(!vis||document.hidden||t-last<33)return;last=t;frame(t)})(0);
  }

  /* ---------- batched strokes, grouped by brightness level ---------- */
  function Buckets(){this.s=[];for(var i=0;i<LEVELS;i++)this.s.push([])}
  Buckets.prototype.add=function(a,x0,y0,x1,y1){var q=Math.min(LEVELS-1,a*LEVELS|0);if(q<0)return;this.s[q].push(x0,y0,x1,y1)};
  Buckets.prototype.stroke=function(g,rgb,alphaMul,width,dx){g.lineWidth=width;g.lineCap='round';
    for(var q=0;q<LEVELS;q++){var s=this.s[q];if(!s.length)continue;
      g.strokeStyle='rgba('+rgb+','+(((q+.5)/LEVELS)*alphaMul).toFixed(3)+')';g.beginPath();
      for(var i=0;i<s.length;i+=4){g.moveTo(s[i]+dx,s[i+1]);g.lineTo(s[i+2]+dx,s[i+3]+.01)}g.stroke()}};

  /* ---------- cloth, Canvas 2D fallback (v4 look; used only without WebGL) ---------- */
  var MASK={edges:function(u){return .15+.85*Math.pow(Math.abs(u-.5)*2,1.2)},right:function(u){return Math.pow(Math.max(0,u),1.4)}};
  function disp(a,b,t,A){return A*(Math.sin(a*.045+t*.9)*.55+Math.sin(b*.06-t*.7+a*.012)*.45+Math.sin((a+b)*.021+t*1.3)*.5+Math.sin(a*.11-b*.05+t*1.7)*.18)}
  var cloth={
    init:function(s,w,h,o){var gap=o.gap||4,cols=o.cols||Math.ceil(w/gap*1.6),rows=o.rows||26,n=0;s.grid=[];s.free=[];s.gap=gap;s.rows=rows;
      s.amax=(cols/2)*gap;s.bmax=(rows-1)*gap;
      for(var j=0;j<rows;j++)for(var i=0;i<cols;i++,n++)s.grid.push({a:(i-cols/2)*gap,b:j*gap,ph:rnd(n+9)*6.283,sp:1+rnd(n+3)*1.5});
      // the second, irregular group: about as many points, scattered at random over the same surface
      for(var k=0;k<s.grid.length;k++){var m=k+50000;
        s.free.push({a:(rnd(m)*2-1)*s.amax,b:rnd(m+1)*s.bmax,ph:rnd(m+2)*6.283,sp:3+rnd(m+3)*4,amp:(1.2+rnd(m+4)*3)*gap})}
      s.body=new Buckets();s.hot=new Buckets()},
    frame:function(g,s,w,h,t,o){
      var A=o.A||9,cy=Math.cos(o.yaw||0),sy=Math.sin(o.yaw||0),f=o.f||h*1.6,pc=Math.cos(o.pitch||0),ps=Math.sin(o.pitch||0);
      var body=s.body,hot=s.hot,i;for(i=0;i<LEVELS;i++){body.s[i].length=0;hot.s[i].length=0}
      function place(a,b,e,out){ // point on the cloth at (a,b), pushed e along the normal; writes screen x,y,depth
        var d=disp(a,b,t,A),da=disp(a+1,b,t,A)-d,db=disp(a,b+1,t,A)-d,X,Y,Z,nx,ny,nz;
        if(o.plane==='strip'){var j=b/s.gap;out[0]=w/2+a*(o.sx||1);out[1]=h*(0.12+0.8*j/(s.rows-1))-(d+e)*(o.k||.5);out[2]=0.55+0.45*j/(s.rows-1);return true}
        if(o.plane==='wall'){var th=o.th||.35,c=Math.cos(th),sn=Math.sin(th),aa=a+s.amax+4,bb=b-s.bmax/2;
          X=(o.x0||-60)+aa*c+d*sn;Z=(o.z0||30)+aa*sn-d*c;Y=bb;nx=sn-da*c;ny=-db;nz=-c-da*sn}
        else{X=a;Y=d;Z=b;nx=-da;ny=1;nz=-db}
        var nl=Math.sqrt(nx*nx+ny*ny+nz*nz);X+=nx/nl*e;Y+=ny/nl*e;Z+=nz/nl*e;
        var X2=X*cy+Z*sy,Z1=-X*sy+Z*cy+(o.camD||0),Y1=Y-(o.camH||0),Y2=Y1*pc+Z1*ps,Z2=-Y1*ps+Z1*pc;
        if(Z2<4)return false;out[0]=w*(o.cx||.5)+f*X2/Z2;out[1]=h*(o.cyy||.5)-f*Y2/Z2;out[2]=(o.near||120)/Z2;return true}
      var P=[0,0,0],Q=[0,0,0],base=o.base||.3,rr=o.r||1;
      // grid on the cloth: only a small jitter along the normal
      for(i=0;i<s.grid.length;i++){var p=s.grid[i];
        if(!place(p.a,p.b,Math.sin(t*p.sp+p.ph)*s.gap*.12,P))continue;
        var fade=MASK[o.mask]?MASK[o.mask](P[0]/w):1;if(fade<.03)continue;
        var dep=Math.min(1,P[2]);body.add(fade*Math.min(1,base+.9*dep)*.75,P[0],P[1],P[0],P[1]+rr*.5)}
      // the free group: darts in and out along the normal; the streak is only the last ~25 ms of travel
      for(i=0;i<s.free.length;i++){var u=s.free[i],ph=t*u.sp+u.ph,m=Math.sin(ph),m0=Math.sin(ph-u.sp*.025);
        if(!place(u.a,u.b,m*u.amp,P)||!place(u.a,u.b,m0*u.amp,Q))continue;
        var fd=MASK[o.mask]?MASK[o.mask](P[0]/w):1;if(fd<.03)continue;
        var dp=Math.min(1,P[2]),a=fd*Math.min(1,base+.9*dp)*(.45+.55*Math.max(0,m));
        var dx=Q[0]-P[0],dy=Q[1]-P[1],L=Math.sqrt(dx*dx+dy*dy),cap=rr*3.5;if(L>cap){dx*=cap/L;dy*=cap/L}
        (m>.6?hot:body).add(a,P[0],P[1],P[0]+dx,P[1]+dy)}
      var wd=rr*2;
      body.stroke(g,'110,50,220',.14,wd*1.2,-rr*.9);hot.stroke(g,'110,50,220',.14,wd*1.2,-rr*.9);  // chromatic fringe
      body.stroke(g,'205,30,48',1,wd,0);hot.stroke(g,'205,30,48',1,wd,0);                          // crimson body
      hot.stroke(g,'240,70,88',.75,wd*.55,0)                                                        // hot core
    }};

  /* ---------- crystal ---------- */
  var crystal={
    init:function(s,w,h,o){s.c=[];var n=o.n||110,cell=9;s.cell=cell;
      for(var i=0;i<n;i++){var ang=rnd(i+1)*6.283,rad=Math.pow(rnd(i+2),.7)*7;
        var gx=Math.round(Math.cos(ang)*rad),gz=Math.round(Math.sin(ang)*rad*.6),gy=Math.round((rnd(i+3)-.35)*7-rad*.25);
        var sz=cell*(1+(rnd(i+4)*3|0));
        s.c.push({x:gx*cell,y:gy*cell,z:gz*cell,s:sz,steps:2+(rnd(i+5)*4|0),hgt:sz*(.4+rnd(i+8)*.9),ph:rnd(i+9)*6.283,sp:.15+rnd(i+10)*.45,fill:rnd(i+11)<.35})}},
    frame:function(g,s,w,h,t,o){
      var yaw=.28+Math.sin(t*.1)*.1,cy=Math.cos(yaw),sy=Math.sin(yaw),pit=.18,pc=Math.cos(pit),ps=Math.sin(pit),f=h*2.4,D=300;
      function P(x,y,z){var X=x*cy+z*sy,Z=-x*sy+z*cy,Y2=y*pc-Z*ps,Z2=y*ps+Z*pc+D;return[w/2+f*X/Z2,h*.55-f*Y2/Z2,Z2]}
      // far to near, so a near black face hides what is behind it
      var order=s.c.map(function(c){return[-(c.x*sy)+(c.z*cy),c]}).sort(function(a,b){return b[0]-a[0]});
      g.lineWidth=.7;
      for(var i=0;i<order.length;i++){var c=order[i][1];
        var fl=.5+.5*Math.sin(t*c.sp+c.ph);fl=fl*fl;if(fl<.04)continue;
        var big=c.s>=s.cell*2;
        for(var k=0;k<c.steps;k++){
          var half=c.s/2*(1-k/(c.steps+.6)),y1=c.y+c.hgt-k*c.s*.12,y0=c.y,a=(0.18+0.7*fl)*(1-k*.13);
          var q=[[-half,-half],[half,-half],[half,half],[-half,half]],top=[],bot=[],m;
          for(m=0;m<4;m++){top.push(P(c.x+q[m][0],y1,c.z+q[m][1]));if(k===0)bot.push(P(c.x+q[m][0],y0,c.z+q[m][1]))}
          if(c.fill&&k===0)poly(g,top,'rgba(214,74,84,'+(a*.12).toFixed(3)+')');
          line(g,top,a);
          if(k===0){line(g,bot,a*.5);for(m=0;m<4;m++)seg(g,top[m],bot[m],a*.6);
            if(big){ // the light-blocking face: always the side that faces the viewer (z = -half)
              var face=[top[0],top[1],bot[1],bot[0]];g.globalCompositeOperation='source-over';poly(g,face,'rgba(4,2,3,'+(0.55+0.4*fl).toFixed(3)+')');
              g.globalCompositeOperation='lighter';line(g,face,a*.9)}}}}
    }};
  function poly(g,pts,fill){g.fillStyle=fill;g.beginPath();g.moveTo(pts[0][0],pts[0][1]);for(var i=1;i<pts.length;i++)g.lineTo(pts[i][0],pts[i][1]);g.closePath();g.fill()}
  function line(g,pts,a){var lw=g.lineWidth;for(var pass=0;pass<2;pass++){g.lineWidth=pass?lw:lw*3.5;g.strokeStyle='rgba(214,40,52,'+(pass?a:a*.18).toFixed(3)+')';g.beginPath();g.moveTo(pts[0][0],pts[0][1]);for(var i=1;i<pts.length;i++)g.lineTo(pts[i][0],pts[i][1]);g.closePath();g.stroke()}g.lineWidth=lw}
  function seg(g,p,q,a){g.strokeStyle='rgba(214,40,52,'+a.toFixed(3)+')';g.beginPath();g.moveTo(p[0],p[1]);g.lineTo(q[0],q[1]);g.stroke()}

  /* ---------- lock ---------- */
  var LOCKSPRITE=(function(){var c=document.createElement('canvas');c.width=8;c.height=32;var g=c.getContext('2d');
    var gr=g.createLinearGradient(0,0,0,32);gr.addColorStop(0,'rgba(200,30,45,.1)');gr.addColorStop(1,'rgba(235,60,66,1)');
    g.fillStyle='rgba(110,50,220,.08)';g.fillRect(0,0,2,32);g.fillStyle=gr;g.fillRect(1,0,7,32);return c})();
  var lock={
    init:function(s,w,h){s.r=[];var n=Math.round(w*h/55);for(var i=0;i<n;i++)s.r.push({x:rnd(i)*w,w:1.2+rnd(i+1)*2.5,h:3+rnd(i+2)*7,sp:20+rnd(i+3)*40,o:rnd(i+4)*h,b:.5+rnd(i+6)*.5})},
    frame:function(g,s,w,h,t){
      for(var n=0;n<s.r.length;n++){var q=s.r[n],y=h-((q.o+t*q.sp)%(h+20)),a=Math.max(0,Math.min(1,y/h))*q.b;if(a<.02)continue;
        g.globalAlpha=a;g.drawImage(LOCKSPRITE,q.x,y,q.w,q.h)}g.globalAlpha=1}};

  var KINDS={cloth:cloth,crystal:crystal,lock:lock};
  var PRESETS={
    floor:{kind:'cloth',plane:'strip',A:5,k:.5,gap:3,rows:6,r:.5,base:.5,sx:1,gridA:.1,freeA:.6,
      mask:'edges'},
    wall:{kind:'cloth',plane:'wall',A:4,th:.38,x0:-70,z0:28,base:.45,cx:.5,cyy:.5,near:40,gap:3.2,rows:34,r:.5,gridA:.08,freeA:.55,
      mask:'right'},
    'cloth-big':{kind:'cloth',plane:'floor',A:9,camH:34,camD:6,pitch:.32,cyy:.5,near:40,gap:4,rows:70,cols:150,r:1.0,gridA:.55},
    'wall-big':{kind:'cloth',plane:'wall',A:5,th:.42,x0:-90,z0:26,base:.75,cx:.5,cyy:.5,near:40,gap:3,rows:60,r:.9,gridA:.75,fang:1.1},
    crystal:{kind:'crystal',grain:.4},
    lock:{kind:'lock',grain:.22}};
  window.Blackwall=function(cv){var o=PRESETS[cv.dataset.bw];if(!o)return;var K=KINDS[o.kind];
    try{var G=o.kind==='cloth'&&glInit(cv);if(G)return setupGL(cv,K,o,G)}catch(e){console.warn('blackwall: WebGL off, using 2D',e)}
    try{setup(cv,K,o)}catch(e){console.error(e)}};
  document.querySelectorAll('canvas[data-bw]').forEach(window.Blackwall);
})();
