// tracking.cpp: beam and spin tracking of one proton in the ring. This is the simulation code of the paper.
// Written with the help of the AI tool Claude (Anthropic).
// Units: u = p/(mc), tau = ct [m], e = qE/(mc^2) and b = qB/(mc) [1/m]. Local axes (r, s, z): r outward, s along the motion of the beam dir = +1, right-handed in this order.
// Deflector: cylindrical capacitor, integrated over the angle. Straight elements: integrated over the length. Fourth-order Runge-Kutta.
// Inside a deflector the energy follows from W = gamma + phi(x,z) = const. dir = +1 (CW) and -1 (CCW) run through the same ring.
// edges = 1: the kinetic energy changes at the edges, and the fringe field turns the spin (used in the paper; energy in the middle of the edge). 2: the same with the energy after the edge, as in Bmad. 0: no edges.
#include <cmath>
#include <cstring>
typedef double D;
#ifndef GSAB
#define GSAB 1.792847356
#endif
static const D G=GSAB;
// magnetic field in each deflector (b = qB/mc, 1/m): radial, vertical, longitudinal. Set before one_turn; zero by default
static D BRI[48]={0},BZI[48]={0},BSI[48]={0};
// roll of each quadrupole about the beam axis [rad]
static D QR[48]={0}; static D QA=0;   // QA: roll of the quadrupole being passed
extern "C" void set_qr(const D*q){ for(int i=0;i<48;i++) QR[i]=q[i]; }
extern "C" void set_b(const D*r,const D*z){ for(int i=0;i<48;i++){BRI[i]=r[i];BZI[i]=z[i];} }
struct Par{ D R0,Lq,Ld,g,g0,b0,u0,eta; int nc,edges,na,nq; const D*dx,*dz,*dG,*eps,*roll; D brs,bzs; };
struct St{ D x,z,ur,uz,gam,S[3],tau; };
static inline void phi_e(const Par&P,int i,D x,D z,D&phi,D&er,D&ez){
  D e0=-P.b0*P.b0*P.g0/P.R0*(1+P.eps[i]); D c=std::cos(P.roll[i]),s=std::sin(P.roll[i]);
  D xp=x*c+z*s; D Rp=P.R0+xp; phi=-e0*P.R0*std::log1p(xp/P.R0); D E=e0*P.R0/Rp; er=E*c; ez=E*s; }
static inline void omega(D gam,const D*u,const D*e,const D*b,D eta,D*O){ // dS/dtau = O x S
  D be[3]={u[0]/gam,u[1]/gam,u[2]/gam}; D ub=u[0]*b[0]+u[1]*b[1]+u[2]*b[2];
  D bxe[3]={be[1]*e[2]-be[2]*e[1],be[2]*e[0]-be[0]*e[2],be[0]*e[1]-be[1]*e[0]};
  D bxb[3]={be[1]*b[2]-be[2]*b[1],be[2]*b[0]-be[0]*b[2],be[0]*b[1]-be[1]*b[0]};
  D bde=be[0]*e[0]+be[1]*e[1]+be[2]*e[2];
  for(int i=0;i<3;i++) O[i]=-((G+1/gam)*b[i]-G/(gam*(gam+1))*ub*u[i]-(G+1/(gam+1))*bxe[i]
        +0.5*eta*(e[i]+bxb[i]-gam/(gam+1)*bde*be[i])); }
// y: x,z,ur,uz,Sr,St,Sz,tau
static void f_arc(const Par&P,int i,D W,int dir,const D*y,D*d){
  D phi,er,ez; phi_e(P,i,y[0],y[1],phi,er,ez); D gam=W-phi; D ut=dir*std::sqrt(gam*gam-1-y[2]*y[2]-y[3]*y[3]);
  D R=P.R0+y[0]; D dt=R*gam/ut; D u[3]={y[2],ut,y[3]}; D e[3]={er,0,ez}; D b[3]={P.brs+BRI[i],BSI[i],P.bzs+BZI[i]};
  D ob=1/gam; D Fr=er+(u[1]*b[2]-u[2]*b[1])*ob, Fz=ez+(u[0]*b[1]-u[1]*b[0])*ob;
  d[0]=R*y[2]/ut; d[1]=R*y[3]/ut; d[2]=ut+dt*Fr; d[3]=dt*Fz;
  D O[3]; omega(gam,u,e,b,P.eta,O); const D*S=y+4;
  d[4]=dt*(O[1]*S[2]-O[2]*S[1])+S[1]; d[5]=dt*(O[2]*S[0]-O[0]*S[2])-S[0]; d[6]=dt*(O[0]*S[1]-O[1]*S[0]); d[7]=dt; }
static void f_str(const Par&P,D gr,D dx,D dz,D gam,D ut2,int dir,const D*y,D*d){
  D us=dir*std::sqrt(ut2-y[2]*y[2]-y[3]*y[3]); D dt=gam/us; D u[3]={y[2],us,y[3]}; D e[3]={0,0,0};
  D c2=std::cos(2*QA),s2=std::sin(2*QA),xq=y[0]-dx,zq=y[1]-dz; D b[3]={gr*(zq*c2-xq*s2)+P.brs,0,gr*(xq*c2+zq*s2)+P.bzs};
  d[0]=y[2]/us; d[1]=y[3]/us; d[2]=dt*(u[1]*b[2]-u[2]*b[1])/gam; d[3]=dt*(u[0]*b[1]-u[1]*b[0])/gam;
  D O[3]; omega(gam,u,e,b,P.eta,O); const D*S=y+4;
  d[4]=dt*(O[1]*S[2]-O[2]*S[1]); d[5]=dt*(O[2]*S[0]-O[0]*S[2]); d[6]=dt*(O[0]*S[1]-O[1]*S[0]); d[7]=dt; }
template<class F> static void rk4(F f,D*y,D h,int n){ D k1[8],k2[8],k3[8],k4[8],t[8];
  for(int s=0;s<n;s++){ f(y,k1); for(int i=0;i<8;i++)t[i]=y[i]+h/2*k1[i]; f(t,k2); for(int i=0;i<8;i++)t[i]=y[i]+h/2*k2[i];
    f(t,k3); for(int i=0;i<8;i++)t[i]=y[i]+h*k3[i]; f(t,k4); for(int i=0;i<8;i++)y[i]+=h/6*(k1[i]+2*k2[i]+2*k3[i]+k4[i]); } }
static void to(const St&a,D*y){y[0]=a.x;y[1]=a.z;y[2]=a.ur;y[3]=a.uz;y[4]=a.S[0];y[5]=a.S[1];y[6]=a.S[2];y[7]=a.tau;}
static void fr(St&a,const D*y){a.x=y[0];a.z=y[1];a.ur=y[2];a.uz=y[3];a.S[0]=y[4];a.S[1]=y[5];a.S[2]=y[6];a.tau=y[7];}
// edge of a deflector: the potential changes by dphi (+phi at the entrance, -phi at the exit)
static void edge(const Par&P,St&a,D dphi,int dir){
  D g1=a.gam-dphi, gm=P.edges==2 ? g1 : a.gam-0.5*dphi; D us=dir*std::sqrt(gm*gm-1-a.ur*a.ur-a.uz*a.uz);
  if(P.edges){ D I=-dphi/us;   // integral of the longitudinal fringe field, which also turns the spin
    D k=(G+1/(gm+1)); D r[3]={-k*a.uz*I,0,k*a.ur*I}; D*S=a.S;
    D d0=r[1]*S[2]-r[2]*S[1],d1=r[2]*S[0]-r[0]*S[2],d2=r[0]*S[1]-r[1]*S[0]; S[0]+=d0;S[1]+=d1;S[2]+=d2; }
  a.gam=g1; }

static void arc(const Par&P,int i,int dir,St&a){
 D phi,er,ez; phi_e(P,i,a.x,a.z,phi,er,ez);
  if(P.edges) edge(P,a,phi,dir); D W=a.gam+phi; D y[8]; to(a,y); D Phi=2*M_PI/(2*P.nc);
  rk4([&](const D*q,D*d){f_arc(P,i,W,dir,q,d);},y,dir*Phi/P.na,P.na); fr(a,y);
  phi_e(P,i,a.x,a.z,phi,er,ez); a.gam=W-phi; if(P.edges) edge(P,a,-phi,dir); }
static void str(const Par&P,int dir,St&a,D L,D gr,D dx,D dz,int n){ D ut2=a.gam*a.gam-1; D y[8]; to(a,y);
  rk4([&](const D*q,D*d){f_str(P,gr,dx,dz,a.gam,ut2,dir,q,d);},y,dir*L/n,n); fr(a,y); }
static void elem(const Par&P,int k,int e,int dir,St&a){
  switch(e){ case 0: arc(P,2*k,dir,a);break; case 4: arc(P,2*k+1,dir,a);break;
    case 2: QA=QR[2*k]; str(P,dir,a,P.Lq, P.g*(1+P.dG[2*k]),P.dx[2*k],P.dz[2*k],P.nq);break;
    case 6: QA=QR[2*k+1]; str(P,dir,a,P.Lq,-P.g*(1+P.dG[2*k+1]),P.dx[2*k+1],P.dz[2*k+1],P.nq);break;
    default: str(P,dir,a,P.Ld,0,0,0,1+(P.brs!=0||P.bzs!=0)*3); } }
static Par read_par(const D*par,const int*ipar,const D*dx,const D*dz,const D*dG,const D*eps,const D*roll){
  Par P; P.R0=par[0];P.Lq=par[1];P.Ld=par[2];P.g=par[3];P.g0=par[4];P.b0=par[5];P.u0=par[6];P.eta=par[7];P.brs=par[8];P.bzs=par[9];
  P.nc=ipar[0];P.edges=ipar[1];P.na=ipar[2];P.nq=ipar[3];P.dx=dx;P.dz=dz;P.dG=dG;P.eps=eps;P.roll=roll;
  return P; }
// One turn, starting at the exit of deflector 2*k0. rec: x, z in the middle of each quadrupole (average of entrance and exit), and gamma
extern "C" void one_turn(const D*par,const int*ipar,const D*dx,const D*dz,const D*dG,const D*eps,const D*roll,int dir,int k0,D*st,D*rec){
  Par P=read_par(par,ipar,dx,dz,dG,eps,roll);
  St a; a.x=st[0];a.z=st[1];a.ur=st[2];a.uz=st[3];a.gam=st[4];a.S[0]=st[5];a.S[1]=st[6];a.S[2]=st[7];a.tau=st[8];
  int N=8*P.nc; int start=8*k0+1;   // dir=+1: forward from here; dir=-1: backward
  for(int m=0;m<N;m++){ int id = dir>0 ? (start+m)%N : ((start-1-m)%N+N)%N; int k=id/8,e=id%8;
    if(rec&&(e==2||e==6)){ int q=2*k+(e==6); 

      rec[3*q]=a.x; rec[3*q+1]=a.z; rec[3*q+2]=a.gam; }
    elem(P,k,e,dir,a);
    if(rec&&(e==2||e==6)){ int q=2*k+(e==6); rec[3*q]=0.5*(rec[3*q]+a.x); rec[3*q+1]=0.5*(rec[3*q+1]+a.z);} }
  st[0]=a.x;st[1]=a.z;st[2]=a.ur;st[3]=a.uz;st[4]=a.gam;st[5]=a.S[0];st[6]=a.S[1];st[7]=a.S[2];st[8]=a.tau; }

extern "C" void set_bs(const D*s){ for(int i=0;i<48;i++) BSI[i]=s[i]; }
