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
uniform vec3 uWc;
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
vec3 col=mix(vec3(.024,.039,.075),vec3(.1,.27,.55),k*k/25.);
col=mix(col,uWc*(.15+k*.17),clamp(w*1.4,0.,1.));
o=vec4(col,1);}`;

export const CELLS = /* glsl */ `uniform sampler2D uSky;
uniform int uCell;
out vec4 o;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
vec3 col=texelFetch(uSky,p/uCell,0).rgb;
ivec2 i=p%uCell;
if(i.x<1||i.y<1)col=mix(col,vec3(.024,.039,.075),.75);
o=vec4(col,1);}`;

export const POINTS_VERTEX = /* glsl */ `in vec4 a;
in vec4 b;
uniform float uD;
uniform vec3 uSc;
out vec4 c;
void main(){float t=a.y+uT*a.w,r=uSc.x+a.x*uSc.y;
vec3 p=vec3(cos(t)*r,a.z*uSc.z,sin(t)*r);
gl_Position=pj(p);
gl_PointSize=clamp(b.w*uD*26./gl_Position.w,uD*.8,uD*9.);
float tw=.75+.25*sin(uT*1.3+a.y*40.);
c=vec4(b.rgb*tw,1);}`;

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
out vec4 o;
void main(){float d=length(q),w=fwidth(d);
if(d>1.)discard;
float far=dot(uF,uO-uC)-uS*sqrt(1.-d*d);
gl_FragDepth=clamp((far*1.001-.2001)/far*.5+.5,0.,1.);
vec3 n=normalize(uR*q.x+uU*q.y-uF*sqrt(max(0.,1.-d*d)));
vec3 L=normalize(normalize(-uO+vec3(.001))*.62-uF*.85+uU*.5+uR*-.3);
float t=uSp;
vec3 p=n;
p.xy=mat2(.93,.36,-.36,.93)*p.xy;
p.xz=mat2(cos(t),sin(t),-sin(t),cos(t))*p.xz;
vec3 w0=p;
p+=uSeed*vec3(1.7,2.3,.9);
vec3 col,atm=vec3(.35,.62,1.);
float sp=0.;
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
float df=dot(n,L),li=smoothstep(-.25,.95,df);
float rim=pow(1.-sqrt(max(0.,1.-d*d)),2.6);
col*=.09+li*1.3;
col+=atm*rim*(.18+li*.95)+atm*smoothstep(.84,1.,d)*.45;
col+=vec3(1.,.95,.85)*sp*pow(max(0.,dot(reflect(-L,n),-uF)),28.)*.75;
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
float a=atan(q.y,q.x);
v=pow(b,7.)*5.+pow(b,2.6)*.55+pow(max(0.,1.-abs(q.y)*34.),2.)*pow(max(0.,1.-abs(q.x)),3.)*.8;}
o=vec4(uG*v*uB+(uM==3?vec3(1.,.96,.9)*pow(max(0.,1.-d*5.),1.5)*1.6:vec3(0)),1);}`;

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
void main(){q=a;
vec3 x=normalize(vec3(1.,.32,0.)),z=normalize(vec3(.12,.26,1.));
vec3 p=uO+(x*a.x+z*a.y)*uS;
k=1.;
gl_Position=pj(p);}`;

export const RING = /* glsl */ `in vec2 q;
out vec4 o;
float h1(float x){return fract(sin(x*91.7)*437.5);}void main(){float d=length(q);
if(d<.58||d>1.)discard;
float s=d*46.,v=mix(h1(floor(s)),h1(floor(s)+1.),smoothstep(0.,1.,fract(s)));
v=.3+.7*v;
v*=smoothstep(.58,.62,d)*smoothstep(1.,.95,d)*(1.-.85*smoothstep(.015,.0,abs(d-.79)));
o=vec4(mix(vec3(.55,.68,.88),vec3(.95,.78,.52),smoothstep(.6,.95,d))*.9,v*.8);}`;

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
