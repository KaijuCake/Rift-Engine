// anisotropic Kuwahara: turns a render into clean brush-like patches. args: in.raw out.raw w h radius sharp  (float32 rgb, 0..1), guide = in luminance
#include <cstdio>
#include <vector>
#include <cmath>
#include <cstdlib>
#include <algorithm>
using namespace std; typedef vector<float> V;
int W,H; static inline int cl(int a,int n){return a<0?0:a>=n?n-1:a;}
void blur(V&a,float s){int r=ceil(s*2.5);V k(2*r+1);float t=0;for(int i=-r;i<=r;i++)t+=k[i+r]=exp(-i*i/(2*s*s));for(auto&x:k)x/=t;V b(W*H);
#pragma omp parallel for
for(int y=0;y<H;y++)for(int x=0;x<W;x++){float q=0;for(int i=-r;i<=r;i++)q+=k[i+r]*a[y*W+cl(x+i,W)];b[y*W+x]=q;}
#pragma omp parallel for
for(int y=0;y<H;y++)for(int x=0;x<W;x++){float q=0;for(int i=-r;i<=r;i++)q+=k[i+r]*b[cl(y+i,H)*W+x];a[y*W+x]=q;}}
int main(int c,char**v){W=atoi(v[4]);H=atoi(v[5]);float R=atof(v[6]),q=atof(v[7]);V I(W*H*3),G(W*H*3),O(W*H*3);FILE*f=fopen(v[1],"rb");fread(I.data(),4,I.size(),f);fclose(f);f=fopen(v[2],"rb");fread(G.data(),4,G.size(),f);fclose(f);
V L(W*H),E(W*H),F(W*H),M(W*H);for(int i=0;i<W*H;i++)L[i]=.3*G[i*3]+.59*G[i*3+1]+.11*G[i*3+2];
for(int y=0;y<H;y++)for(int x=0;x<W;x++){auto g=[&](int a,int b){return L[cl(y+b,H)*W+cl(x+a,W)];};float gx=g(1,-1)+2*g(1,0)+g(1,1)-g(-1,-1)-2*g(-1,0)-g(-1,1),gy=g(-1,1)+2*g(0,1)+g(1,1)-g(-1,-1)-2*g(0,-1)-g(1,-1);E[y*W+x]=gx*gx;F[y*W+x]=gx*gy;M[y*W+x]=gy*gy;}
blur(E,2.2);blur(F,2.2);blur(M,2.2);const int N=8;
#pragma omp parallel for schedule(dynamic,8)
for(int y=0;y<H;y++)for(int x=0;x<W;x++){int i=y*W+x;float e=E[i],f=F[i],g=M[i],d=sqrt(max(0.f,(e-g)*(e-g)+4*f*f)),l1=.5*(e+g+d),l2=.5*(e+g-d),A=(l1+l2)>1e-7?(l1-l2)/(l1+l2):0,ph=atan2(l1-e,-f);if(fabs(f)<1e-9&&fabs(l1-e)<1e-9)ph=M_PI/2;float a=R*(1+A),b=R/(1+A),cs=cos(ph),sn=sin(ph);
float m[N][3]={},s[N][3]={},w[N]={};int mx=ceil(sqrt(a*a*cs*cs+b*b*sn*sn)),my=ceil(sqrt(a*a*sn*sn+b*b*cs*cs));
for(int dy=-my;dy<=my;dy++)for(int dx=-mx;dx<=mx;dx++){float u=(dx*cs+dy*sn)/a,t=(-dx*sn+dy*cs)/b,r2=u*u+t*t;if(r2>1)continue;const float*p=&I[(cl(y+dy,H)*W+cl(x+dx,W))*3];float ang=atan2(t,u)/(2*M_PI)*N;for(int k=0;k<N;k++){float da=ang-k;da-=N*round(da/N);float wt=r2<1e-6?1.f/N:max(0.f,1-fabs(da)*.8f)*exp(-2*r2);if(wt<=0)continue;w[k]+=wt;for(int j=0;j<3;j++){m[k][j]+=wt*p[j];s[k][j]+=wt*p[j]*p[j];}}}
float o[3]={},t=0;for(int k=0;k<N;k++){if(w[k]<=0)continue;float sg=0;for(int j=0;j<3;j++){m[k][j]/=w[k];sg+=max(0.f,s[k][j]/w[k]-m[k][j]*m[k][j]);}float al=1/(1+pow(255*sqrt(sg)*.35f,q));t+=al;for(int j=0;j<3;j++)o[j]+=al*m[k][j];}
for(int j=0;j<3;j++)O[i*3+j]=o[j]/t;}
f=fopen(v[3],"wb");fwrite(O.data(),4,O.size(),f);fclose(f);}
