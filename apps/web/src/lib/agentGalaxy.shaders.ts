/* The galaxy's shaders. Positions are in the world, with the camera in uC, uR, uU, uF, and uP. */

export const HEAD = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uC,uR,uU,uF;
uniform vec2 uP;
uniform float uT;
vec4 pj(vec3 p){vec3 v=p-uC;
float z=dot(uF,v);
return vec4(dot(uR,v)*uP.x,dot(uU,v)*uP.y,z*1.001-.2001,z);}
`;

export const NOISE = /* glsl */ `float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

export const FULL_VERTEX = /* glsl */ `in vec2 a;
void main(){gl_Position=vec4(a,0,1);}`;

export const SKY = /* glsl */ `uniform vec2 uV;
uniform vec4 uW;
uniform vec3 uWc,uSkyBase,uSkyGlow;
out vec4 o;
void main(){vec2 c=floor(gl_FragCoord.xy);
vec2 p=c/uV.y;
vec3 d=normalize(uF*2.2+uR*(p.x*2.-uV.x/uV.y)+uU*(p.y*2.-1.));
float n=fb(d*2.6+vec3(0,0,uT*.012)),m=fb(d*5.+n*2.);
float v=smoothstep(.36,.85,n)*1.1+(m-.5)*.8;
v=clamp(v,0.,1.)*4.6;
float w=0.;
if(uW.w>0.){float q=distance(c,uW.xy)-uW.z;
w=exp(-q*q/160.)*uW.w;}
ivec2 z=ivec2(mod(c,4.));
float B[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
float k=min(5.,floor(v+w*5.+B[z.y*4+z.x]/16.));
vec3 col=mix(uSkyBase,uSkyGlow,k*k/25.);
col=mix(col,uWc*(.15+k*.17),clamp(w*1.4,0.,1.));
o=vec4(col,1);}`;

export const CELLS = /* glsl */ `uniform sampler2D uSky;
uniform int uCell;
uniform vec3 uSkyBase;
out vec4 o;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
vec3 col=texelFetch(uSky,p/uCell,0).rgb;
ivec2 i=p%uCell;
if(i.x<1||i.y<1)col=mix(col,uSkyBase,.75);
o=vec4(col,1);}`;

export const POINTS_VERTEX = /* glsl */ `in vec4 a;
in vec4 b;
uniform float uD,uDustMix;
uniform vec3 uSc,uDust;
out vec4 c;
void main(){float t=a.y+uT*a.w,r=uSc.x+a.x*uSc.y;
vec3 p=vec3(cos(t)*r,a.z*uSc.z,sin(t)*r);
gl_Position=pj(p);
gl_PointSize=clamp(b.w*uD*26./gl_Position.w,uD*.8,uD*9.);
float tw=.75+.25*sin(uT*1.3+a.y*40.);
vec3 k=mix(b.rgb,dot(b.rgb,vec3(.3,.45,.25))*uDust*1.7,uDustMix);
c=vec4(k*tw,1);}`;

export const POINTS = /* glsl */ `in vec4 c;
out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.;
o=vec4(c.rgb*pow(max(0.,1.-d),1.6),1);}`;

export const BILLBOARD = /* glsl */ `in vec2 a;
uniform vec3 uO;
uniform float uS;
out vec2 q;
void main(){q=a;
gl_Position=pj(uO+(uR*a.x+uU*a.y)*uS);}`;

export const PLANET = /* glsl */ `in vec2 q;
uniform vec3 uO;
uniform float uS;
uniform int uK;
uniform float uSp,uSeed,uTinted,uAlpha,uLight,uHaze,uStorm;
uniform vec3 uTint;
#ifdef HD
uniform samplerCube uSurf;
uniform float uBaked,uN,uBump,uCity,uRinged;
uniform vec4 uOcc[4];
float h1(float x){return fract(sin(x*91.7)*437.5);}
#endif
out vec4 o;
void main(){float d=length(q),w=fwidth(d);
if(d>1.)discard;
float far=dot(uF,uO-uC)-uS*sqrt(1.-d*d);
gl_FragDepth=clamp((far*1.001-.2001)/far*.5+.5,0.,1.);
vec3 n=normalize(uR*q.x+uU*q.y-uF*sqrt(max(0.,1.-d*d)));
#ifdef HD
vec3 L=normalize(-uO+vec3(.001));
#else
vec3 L=normalize(normalize(-uO+vec3(.001))*.62-uF*.85+uU*.5+uR*-.3);
#endif
float t=uSp;
vec3 p=n;
p.xy=mat2(.93,.36,-.36,.93)*p.xy;
p.xz=mat2(cos(t),sin(t),-sin(t),cos(t))*p.xz;
vec3 w0=p;
p+=uSeed*vec3(1.7,2.3,.9);
vec3 col,atm=vec3(.35,.62,1.);
float sp=0.,hgt=.5;
vec3 nb=n;
#ifdef HD
if(uBaked>.5){vec4 sf=texture(uSurf,w0);
col=sf.rgb;
hgt=sf.a;
atm=uK==1?vec3(1.,.6,.3):uK==2?vec3(.7,.82,1.):uK==3?vec3(.45,.95,1.):uK==5?vec3(.35,.95,.8):uK==4?vec3(.5,.6,.8):vec3(.35,.62,1.);
sp=(uK==0||uK==5)?1.-smoothstep(.47,.51,hgt):uK==3?.5:0.;
if(uK==0||uK==5){float c=smoothstep(.5,.74,fb(p*vec3(3.,5.,3.)+vec3(t*.4,0,9.)));
col=mix(col,vec3(.95,.97,1.),c*.85);
sp*=1.-c;}
float e=1.5/uN;
vec3 t1=normalize(cross(w0,abs(w0.y)>.95?vec3(1,0,0):vec3(0,1,0))),t2=cross(w0,t1);
float hx=texture(uSurf,normalize(w0+t1*e)).a-hgt,hy=texture(uSurf,normalize(w0+t2*e)).a-hgt;
vec3 g=normalize(w0-(t1*hx+t2*hy)*uBump/e);
g.xz=transpose(mat2(cos(t),sin(t),-sin(t),cos(t)))*g.xz;
g.xy=transpose(mat2(.93,.36,-.36,.93))*g.xy;
nb=g;}
else
#endif
if(uK==0){float l=fb(p*2.1+3.);
float g=smoothstep(.49,.53,l);
col=mix(mix(vec3(.02,.1,.3),vec3(.07,.32,.62),smoothstep(.3,.5,l)),mix(vec3(.16,.34,.3),vec3(.55,.52,.38),smoothstep(.53,.68,l)),g);
sp=(1.-g);
col=mix(col,vec3(.82,.92,1.),smoothstep(.78,.9,abs(w0.y)+l*.15));
float c=fb(p*vec3(3.,5.,3.)+vec3(t*.4,0,9.));
col=mix(col,vec3(.95,.97,1.),smoothstep(.5,.72,c)*.85);}
else if(uK==1){float l=fb(p*3.2+fb(p*2.)*1.6);
col=mix(vec3(.2,.07,.03),vec3(.85,.48,.2),smoothstep(.28,.7,l));
float cr=fb(p*9.);
col*=.72+.5*cr;
col=mix(col,vec3(1.,.78,.5),smoothstep(.62,.78,l));
atm=vec3(1.,.6,.3);}
else if(uK==2){float f=fb(p*vec3(2.,6.,2.)+t*.15);
float b=sin(w0.y*13.+uSeed+f*5.);
col=mix(vec3(.2,.3,.46),vec3(.78,.84,.93),smoothstep(-.7,.9,b));
col=mix(col,vec3(.88,.7,.48),smoothstep(.35,.95,sin(w0.y*7.+uSeed+f*3.))*.75);
float s=length((w0-normalize(vec3(.5,-.3,.8)))*vec3(1.,2.,1.));
col=mix(vec3(.75,.4,.22),col,smoothstep(.18,.34,s));
atm=vec3(.7,.82,1.);}
else if(uK==3){float l=fb(p*2.6),c=abs(fb(p*4.5+l)-.48);
col=mix(vec3(.2,.5,.62),vec3(.8,.96,1.),smoothstep(.3,.65,l));
col=mix(vec3(.04,.2,.36),col,smoothstep(0.,.05,c));
sp=.6;
atm=vec3(.45,.95,1.);}
else if(uK==5){float l=fb(p*2.4+fb(p*3.)),c=fb(p*vec3(3.,7.,3.)+vec3(t*.3,0,0.));
col=mix(vec3(.02,.1,.2),vec3(.25,.62,.5),smoothstep(.35,.62,l));
col=mix(col,vec3(.85,.95,.88),smoothstep(.48,.75,c)*.8);
atm=vec3(.35,.95,.8);}
else{float l=fb(p*5.);
col=vec3(.42,.5,.62)*(.45+l);
atm=vec3(.5,.6,.8);}
if(uK!=4){float ha=sin(uSeed*2.1)*.38;
vec3 ax=vec3(.57735);
col=max(vec3(0),col*cos(ha)+cross(ax,col)*sin(ha)+ax*dot(ax,col)*(1.-cos(ha)));}
col=mix(col,(.25+dot(col,vec3(.4)))*uTint*1.25,uTinted);
atm=mix(atm,uTint,uTinted);
if(uHaze>.01){float s=fb(p*vec3(1.6,5.,1.6)+vec3(uT*.07,0.,0.)+fb(p*2.));
col=mix(col,vec3(.66,.56,.42),uHaze*(.4+.6*smoothstep(.3,.62,s)));
atm=mix(atm,vec3(.85,.7,.5),uHaze);}
float bolt=0.;
if(uStorm>.01){float s=fb(p*vec3(2.2,5.5,2.2)+vec3(uT*.22,0.,uT*.05));
float cloud=smoothstep(.34,.6,s)*uStorm;
col=mix(col,mix(vec3(.07,.06,.09),vec3(.34,.3,.36),smoothstep(.5,.75,s)),cloud*.85);
float k=floor(uT*5.+uSeed),z=fract(sin(k*91.7)*4375.5);
float vein=1.-smoothstep(0.,.035,abs(fb(p*3.6+k*1.7)-.48));
float spot=smoothstep(.75,.05,length(n-normalize(uR*(fract(z*17.)-.5)+uU*(fract(z*31.)-.5)*1.4-uF)));
bolt=step(.88,z)*uStorm*(vein*1.6+.55)*spot*(1.-fract(uT*5.+uSeed)*.8);}
#ifdef HD
float df=dot(n,L),li=smoothstep(-.1,.65,dot(nb,L)),mu=sqrt(max(0.,1.-d*d));
float rim=pow(1.-mu,2.6),day=smoothstep(-.35,.3,df),back=pow(max(0.,dot(L,uF)),3.);
float shade=1.;
vec3 P=uO+n*uS;
if(uRinged>.5){vec3 rx=normalize(vec3(1.,.32,0.)),rz=normalize(vec3(.12,.26,1.)),N=normalize(cross(rx,rz));
float dn=dot(L,N),tt=dot(uO-P,N)/(abs(dn)<1e-3?1e-3:dn);
if(tt>0.){float r=length(P+L*tt-uO)/(uS*1.95),s1=r*46.;
float v=mix(h1(floor(s1)),h1(floor(s1)+1.),smoothstep(0.,1.,fract(s1)));
shade*=1.-.8*(.3+.7*v)*smoothstep(.58,.62,r)*smoothstep(1.,.95,r);}}
for(int i=0;i<4;i++){vec4 m=uOcc[i];
if(m.w<=0.)continue;
vec3 oc=P-m.xyz;
float b=dot(oc,L);
if(b<0.){float dd=sqrt(max(dot(oc,oc)-b*b,0.));
shade*=mix(.12,1.,smoothstep(m.w*.78,m.w*1.18,dd));}}
col*=.16+.22*mu+li*1.65*shade;
col+=atm*rim*(.08+day*1.25*shade)+atm*smoothstep(.84,1.,d)*(.12+.6*day*shade);
col+=atm*pow(rim,.6)*back*1.4;
col+=vec3(1.,.95,.85)*sp*pow(max(0.,dot(reflect(-L,nb),-uF)),48.)*2.4*step(0.,df)*shade;
if(uBaked>.5){float night=1.-smoothstep(-.3,.12,df*shade);
if(uCity>0.){vec3 f=w0*150.,cell=floor(f);
float dots=step(.78,h(cell))*smoothstep(.42,.05,length(fract(f)-.5)),metro=smoothstep(.55,.8,ns(w0*18.+uSeed))*.35;
float lit=mix(dots,metro,smoothstep(.35,.9,length(fwidth(f))));
col+=vec3(1.,.72,.38)*lit*step(.5,hgt)*night*uCity*2.4;}
if(uK==1)col+=vec3(1.,.34,.07)*smoothstep(.1,.03,hgt)*(.45+1.4*night)*1.5;}
#else
float df=dot(n,L),li=smoothstep(-.25,.95,df);
float rim=pow(1.-sqrt(max(0.,1.-d*d)),2.6);
col*=.09+li*1.3;
col+=atm*rim*(.18+li*.95)+atm*smoothstep(.84,1.,d)*.45;
col+=vec3(1.,.95,.85)*sp*pow(max(0.,dot(reflect(-L,n),-uF)),28.)*.75;
#endif
col+=vec3(.72,.82,1.)*bolt;
o=vec4(pow(col,vec3(.9))*uLight,(1.-smoothstep(1.-w*1.5,1.,d))*uAlpha);}`;

export const GLOW = /* glsl */ `in vec2 q;
uniform vec3 uG;
uniform float uB;
uniform int uM;
out vec4 o;
void main(){float d=length(q);
float v;
if(uM==0)v=pow(max(0.,1.-d),3.);
else if(uM==1){v=pow(max(0.,1.-d),2.2)*smoothstep(.36,.44,d)*2.2+exp(-pow((d-.43)*26.,2.))*.35;}
else if(uM==2){v=exp(-pow((d-.86)*12.,2.))+exp(-pow((d-.7)*6.,2.))*.3;
v*=smoothstep(1.,.95,d);}
else if(uM==4){float w=fwidth(d),a=atan(q.y,q.x)+uT*.5;
float seg=smoothstep(.1,.2,abs(sin(a*1.5)));
v=smoothstep(w*2.2,w*.6,abs(d-.84))*seg*1.1+smoothstep(w*1.2,0.,abs(d-.94))*.3+exp(-pow((d-.8)*9.,2.))*.16*smoothstep(1.,.9,d);}
else{float b=max(0.,1.-d);
v=pow(b,7.)*5.+pow(b,2.6)*.55+pow(max(0.,1.-abs(q.y)*34.),2.)*pow(max(0.,1.-abs(q.x)),3.)*.8;}
o=vec4(uG*v*uB+(uM==3?vec3(1.,.96,.9)*pow(max(0.,1.-d*5.),1.5)*1.6:vec3(0)),1);
#ifdef HD
o.rgb=min(o.rgb,vec3(1));
#endif
}`;

export const RIBBON_VERTEX = /* glsl */ `in vec2 a;
uniform vec4 uQ;
uniform vec3 uO;
out float g;
out float e;
void main(){float r=uQ.x+a.y*uQ.y;
vec3 p=vec3(cos(a.x)*r,0.,sin(a.x)*r);
float c=cos(uQ.z),s=sin(uQ.z);
p=vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z);
g=a.x;
e=a.y;
gl_Position=pj(p+uO);}`;

export const RIBBON = /* glsl */ `in float g;
in float e;
uniform vec4 uQ;
uniform vec3 uG;
uniform vec3 uB;
uniform float uL;
out vec4 o;
void main(){float b=fract((uQ.w-g)/6.28318)*6.28318,f=max(0.,1.-b/uL);
float v=uB.x+pow(f,2.+uL*.5)*uB.y*smoothstep(uB.z*.85,uB.z,b);
o=vec4(uG*v*(1.-abs(e)*.6),1);}`;

export const RING_VERTEX = /* glsl */ `in vec2 a;
uniform vec3 uO;
uniform float uS;
out vec2 q;
out float k;
#ifdef HD
out vec3 vW;
#endif
void main(){q=a;
vec3 x=normalize(vec3(1.,.32,0.)),z=normalize(vec3(.12,.26,1.));
vec3 p=uO+(x*a.x+z*a.y)*uS;
k=1.;
#ifdef HD
vW=p;
#endif
gl_Position=pj(p);}`;

export const RING = /* glsl */ `in vec2 q;
#ifdef HD
in vec3 vW;
uniform vec3 uO;
uniform float uS;
#endif
out vec4 o;
float h1(float x){return fract(sin(x*91.7)*437.5);}void main(){float d=length(q);
if(d<.58||d>1.)discard;
float s=d*46.,v=mix(h1(floor(s)),h1(floor(s)+1.),smoothstep(0.,1.,fract(s)));
v=.3+.7*v;
v*=smoothstep(.58,.62,d)*smoothstep(1.,.95,d)*(1.-.85*smoothstep(.015,.0,abs(d-.79)));
o=vec4(mix(vec3(.55,.68,.88),vec3(.95,.78,.52),smoothstep(.6,.95,d))*.9,v*.8);
#ifdef HD
vec3 L=normalize(-uO+vec3(.001)),oc=vW-uO,N=normalize(cross(vec3(1.,.32,0.),vec3(.12,.26,1.)));
float r=uS/1.95,b=dot(oc,L),dd=sqrt(max(dot(oc,oc)-b*b,0.));
float sh=b<0.?smoothstep(r*.9,r*1.05,dd):1.;
o.rgb*=mix(.12,1.,sh)*(.6+.65*abs(dot(N,L)));
#endif
}`;

export const BEAM_VERTEX = /* glsl */ `in vec2 a;
uniform vec3 uA,uZ;
uniform float uD;
out float g;
void main(){float t=fract(a.x+uT*.07);
vec3 m=(uA+uZ)*.5+vec3(0.,.8,0.);
vec3 p=mix(mix(uA,m,t),mix(m,uZ,t),t);
g=smoothstep(0.,.12,t)*smoothstep(1.,.88,t);
gl_Position=pj(p);
gl_PointSize=uD*5.;}`;

export const BEAM = /* glsl */ `in float g;
out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.;
o=vec4(vec3(1.,.68,.3)*pow(max(0.,1.-d),1.3)*g,1);}`;

export const SPARKS_VERTEX = /* glsl */ `in vec2 a;
uniform vec3 uO;
uniform float uS,uB,uD;
out float g;
void main(){float i=a.x*64.;
float y=1.-2.*(i+.5)/64.,r=sqrt(1.-y*y),t=i*2.39996;
float far=.5+fract(sin(i*12.99)*43758.5)*1.9,out_=1.-pow(1.-uB,3.);
vec3 p=uO+vec3(cos(t)*r,y,sin(t)*r)*uS*(1.+out_*far);
g=pow(1.-uB,1.6);
gl_Position=pj(p);
gl_PointSize=clamp(uS*uP.y*uD*26./gl_Position.w,uD*2.5,uD*8.);}`;

export const SPARKS = /* glsl */ `in float g;
uniform vec3 uG;
out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.;
o=vec4((uG+.35)*pow(max(0.,1.-d),1.4)*g*1.4,1);}`;

/** The thin lines between the stars of one day. */
export const THREADS = /* glsl */ `in vec4 c;
out vec4 o;
void main(){o=vec4(c.rgb*.22,1);}`;

/** A head that flies from uA to uZ with its tail behind it. */
export const COMET_VERTEX = /* glsl */ `in vec2 a;
uniform vec3 uA,uZ;
uniform float uB,uD;
out float g;
void main(){float e=uB*1.35-a.x*.32,t=clamp(e,0.,1.);
t=t*t*(3.-2.*t);
vec3 m=(uA+uZ)*.5+vec3(0.,4.,0.);
vec3 p=mix(mix(uA,m,t),mix(m,uZ,t),t);
g=step(0.,e)*pow(1.-a.x,1.5)*smoothstep(1.,.8,uB)*1.4;
gl_Position=pj(p);
gl_PointSize=uD*(3.+9.*pow(1.-a.x,3.));}`;

/** Compiles a shader's HD branch: the light pass with real sunlight and baked surfaces. */
export const HD = "#define HD 1\n";

/** The light pass: what shines past 1 leaves the frame as bloom. */
export const BRIGHT = /* glsl */ `uniform sampler2D uSrc;
uniform vec2 uSize;
uniform float uCut;
out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uSize,t=.5/uSize;
vec3 c=(texture(uSrc,uv+vec2(-t.x,-t.y)).rgb+texture(uSrc,uv+vec2(t.x,-t.y)).rgb+texture(uSrc,uv+vec2(-t.x,t.y)).rgb+texture(uSrc,uv+t).rgb)*.25;
float b=max(c.r,max(c.g,c.b)),k=max(b-uCut,0.);
k=k*k/(k+.5);
o=vec4(c*k/max(b,1e-4),1);}`;

export const BLUR_DOWN = /* glsl */ `uniform sampler2D uSrc;
uniform vec2 uSize;
out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uSize,t=.5/uSize;
vec3 c=texture(uSrc,uv).rgb*4.+texture(uSrc,uv-t).rgb+texture(uSrc,uv+t).rgb+texture(uSrc,uv+vec2(t.x,-t.y)).rgb+texture(uSrc,uv-vec2(t.x,-t.y)).rgb;
o=vec4(c/8.,1);}`;

export const BLUR_UP = /* glsl */ `uniform sampler2D uSrc;
uniform vec2 uSize;
out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uSize,t=.5/uSize;
vec3 c=texture(uSrc,uv+vec2(-t.x*2.,0.)).rgb+texture(uSrc,uv+vec2(t.x*2.,0.)).rgb+texture(uSrc,uv+vec2(0.,-t.y*2.)).rgb+texture(uSrc,uv+vec2(0.,t.y*2.)).rgb;
c+=(texture(uSrc,uv+vec2(-t.x,t.y)).rgb+texture(uSrc,uv+t).rgb+texture(uSrc,uv-t).rgb+texture(uSrc,uv+vec2(t.x,-t.y)).rgb)*2.;
o=vec4(c/12.,1);}`;

/**
 * Blurs and dims what lies outside the circles in focus (each: middle, sharp radius, blurred
 * radius; none when the radius is 0), then leaves everything under .8 as it is, so the theme's
 * colors stay true, and rolls the rest off.
 */
export const COMPOSE = /* glsl */ `uniform sampler2D uScene,uBloom,uSoft;
uniform vec2 uSize;
uniform vec4 uFocus[6];
uniform float uGlow,uDof;
out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uSize;
vec3 c=texture(uScene,uv).rgb;
if(uDof>0.){float k=1.;
for(int i=0;i<6;i++){vec4 f=uFocus[i];
if(f.z>0.)k=min(k,smoothstep(f.z,f.w,length(gl_FragCoord.xy-f.xy)));}
k*=uDof;
c=mix(c,texture(uSoft,uv).rgb*(1.-.18*k),k);}
c+=texture(uBloom,uv).rgb*uGlow;
vec3 over=max(c-.8,0.);
c=min(c,.8)+.2*(1.-exp(-over/.2));
o=vec4(c,1);}`;

/** Paints one face of a planet's surface once, far richer than a frame could afford. */
export const BAKE = /* glsl */ `uniform int uFace,uK;
uniform float uSeed,uN;
out vec4 o;
float f8(vec3 p){float a=.5,s=0.;for(int i=0;i<8;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
float craters(vec3 p,float scale,float keep){vec3 c=p*scale,i=floor(c),f=fract(c);
float v=0.;
for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=i+vec3(x,y,z);
if(h(g+5.3)>keep)continue;
vec3 r=vec3(h(g),h(g+11.1),h(g+23.7));
float rad=.18+.3*h(g+7.7),k=length(vec3(x,y,z)+r-f)/rad;
v+=k<1.?(k*k-1.)*.55*rad:0.;
v+=exp(-pow((k-1.)*4.5,2.))*.22*rad;}
return v;}
void main(){vec2 uv=gl_FragCoord.xy/uN*2.-1.;
vec3 w0=normalize(uFace==0?vec3(1.,-uv.y,-uv.x):uFace==1?vec3(-1.,-uv.y,uv.x):uFace==2?vec3(uv.x,1.,uv.y):uFace==3?vec3(uv.x,-1.,-uv.y):uFace==4?vec3(uv.x,-uv.y,1.):vec3(-uv.x,-uv.y,-1.));
vec3 p=w0+uSeed*vec3(1.7,2.3,.9);
vec3 col;
float a=.5;
if(uK==0||uK==5){bool teal=uK==5;
float l=teal?f8(p*2.4+f8(p*3.)*.9):f8(p*2.1+3.+fb(p*1.3)*.7);
float sea=teal?.56:.5,land=smoothstep(sea-.01,sea+.03,l),wet=f8(p*6.+9.);
vec3 deep=teal?vec3(.01,.09,.16):vec3(.012,.06,.2),shallow=teal?vec3(.1,.55,.52):vec3(.05,.28,.55);
vec3 ocean=mix(deep,shallow,smoothstep(sea-.2,sea,l));
vec3 low=mix(vec3(.5,.44,.28),teal?vec3(.16,.42,.3):vec3(.11,.3,.12),smoothstep(.42,.6,wet));
vec3 high=mix(low,vec3(.42,.38,.33),smoothstep(sea+.1,sea+.2,l));
high=mix(high,vec3(.92,.94,.96),smoothstep(sea+.2,sea+.26,l));
col=mix(ocean,high,land);
col=mix(col,vec3(.86,.93,1.),smoothstep(.8,.9,abs(w0.y)+l*.15));
a=mix(.45,.52+max(l-sea,0.)*.8,land);}
else if(uK==1){float l=f8(p*3.2+fb(p*2.)*1.6),cr=craters(p,3.,.55)+craters(p,7.,.45)*.5;
col=mix(vec3(.18,.06,.03),vec3(.86,.5,.22),smoothstep(.28,.72,l+cr*.5));
col*=.75+.45*f8(p*11.);
col=mix(col,vec3(1.,.8,.52),smoothstep(.64,.8,l));
float fis=abs(fb(p*5.)-.5);
a=clamp(.3+l*.5+cr,0.,1.)*smoothstep(.0,.035,fis)+.02;
col*=mix(.25,1.,smoothstep(.0,.04,fis));}
else if(uK==2){vec3 q=p+vec3(fb(p*vec3(2.,6.,2.)),0.,fb(p*vec3(2.,6.,2.)+5.))*.5;
float t=f8(q*vec3(1.5,9.,1.5)),b=sin(w0.y*13.+uSeed+t*4.5),b2=sin(w0.y*31.+uSeed*2.+t*7.);
col=mix(vec3(.2,.3,.46),vec3(.8,.85,.93),smoothstep(-.7,.9,b));
col=mix(col,vec3(.88,.7,.48),smoothstep(.35,.95,sin(w0.y*7.+uSeed+t*3.))*.75);
col*=.88+.18*b2;
vec3 spot=normalize(vec3(.5+sin(uSeed)*.3,-.3,.8));
float sd=length((w0-spot)*vec3(1.,2.2,1.)),sw=f8(p*12.);
col=mix(mix(vec3(.8,.38,.2),vec3(.95,.7,.5),smoothstep(.06,.16,sd+sw*.05)),col,smoothstep(.16,.3,sd+sw*.06));}
else if(uK==3){float l=f8(p*2.6),c=abs(f8(p*4.5+l)-.48),c2=abs(fb(p*14.)-.5);
col=mix(vec3(.16,.42,.55),vec3(.66,.82,.9),smoothstep(.3,.65,l));
col=mix(vec3(.03,.18,.34),col,smoothstep(0.,.045,c));
col=mix(col*.82,col,smoothstep(0.,.03,c2));
a=.35+.4*smoothstep(0.,.05,c)+l*.2;}
else{float l=f8(p*5.),cr=craters(p,2.5,.6)+craters(p,6.,.5)*.6+craters(p,14.,.45)*.35;
col=vec3(.42,.47,.55)*(.42+l*.9+cr*.9);
a=clamp(.45+l*.3+cr*1.2,0.,1.);}
o=vec4(clamp(col,0.,1.),a);}`;
