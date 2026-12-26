# 大きすぎる関数を WebKit の最適化対象から外す（中身の動きは変えない）: 先頭に「飛び越える空の区間」を足して 100,000 バイトを超えさせる
import sys,gzip
T=int(sys.argv[1]);src,dst=sys.argv[2:4]
def leb(b,i):
    r=s=0
    while 1:
        x=b[i];i+=1;r|=(x&127)<<s;s+=7
        if x<128:return r,i
def enc(n):
    o=b''
    while 1:
        x=n&127;n>>=7
        if n:o+=bytes([x|128])
        else:return o+bytes([x])
b=open(src,'rb').read();i=8;out=[b[:8]];cnt=0
while i<len(b):
    n,j=leb(b,i+1);e=j+n
    if b[i]!=10:out.append(b[i:e])
    else:
        c,k=leb(b,j);p=[enc(c)]
        for _ in range(c):
            l,k=leb(b,k);f=b[k:k+l];k+=l
            if T<=l<=101000:
                nl,z=leb(f,0)
                for _ in range(nl):x,z=leb(f,z);z+=1
                f=f[:z]+b'\x02\x40\x0c\x00'+b'\x01'*(102000-l)+b'\x0b'+f[z:];cnt+=1
            p+= [enc(len(f)),f]
        p=b''.join(p);out.append(b'\x0a'+enc(len(p))+p)
    i=e
r=b''.join(out);gz=gzip.compress(r,9,mtime=0);open(dst,'wb').write(gz);print(src.split('/')[-1],'padded',cnt,len(b),len(r),len(gz))
