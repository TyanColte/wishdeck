export function buildBookmarkletCode(origin: string): string {
  let cleanOrigin = "http://localhost:3040";
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      cleanOrigin = parsed.origin.replace(/\/+$/, "");
    }
  } catch {
    // Use fallback origin
  }
  const shareUrlLiteral = JSON.stringify(`${cleanOrigin}/share`);
  return `javascript:(()=>{const q=(s)=>document.querySelector(s)?.getAttribute('content')||'';const g=(s)=>document.querySelector(s)?.textContent?.trim()||'';let t='',im='',pr='';for(const el of document.querySelectorAll('script[type="application/ld+json"]')){try{const d=JSON.parse(el.textContent||'');const list=[].concat(d,d&&d['@graph']||[]);const p=list.find((x)=>x&&/Product/i.test(String(x['@type']||'')));if(p){if(!t&&p.name)t=String(p.name);if(!im&&p.image){const img=Array.isArray(p.image)?p.image[0]:p.image;im=typeof img==='string'?img:(img&&(img.url||img.contentUrl||img.contentURL))||'';}const of=Array.isArray(p.offers)?p.offers[0]:p.offers;if(!pr&&of){pr=String(of.price??of.lowPrice??'');}}}catch{}}const h1=([...document.querySelectorAll('h1')].find((el)=>{if(el.closest('nav,header,aside,[role="dialog"],[aria-hidden="true"]'))return false;const r=el.getBoundingClientRect();const txt=el.textContent?.trim()||'';return r.width>0&&r.height>0&&txt&&!/^chat history$/i.test(txt);})?.textContent?.trim()||'');t=t||g('#productTitle')||g('#title')||q('meta[property="og:title"]')||h1||document.title;const amzImg=document.querySelector('#landingImage')||document.querySelector('#imgBlkFront');im=im||(amzImg&&(amzImg.getAttribute('data-old-hires')||amzImg.getAttribute('src')))||'';const badImg=(s)=>/prime|rufus|logo|sprite|icon|badge|banner|pixel|nav-/i.test(s);const metaImg=q('meta[property="og:image:secure_url"]')||q('meta[property="og:image"]')||q('meta[name="twitter:image"]');if(!im&&metaImg&&!badImg(metaImg))im=metaImg;if(!im){im=([...document.images].filter((i)=>i.naturalWidth>=180&&/^https?:/i.test(i.src)&&!badImg((i.src||'')+' '+(i.alt||''))).sort((a,b)=>b.naturalWidth*b.naturalHeight-a.naturalWidth*a.naturalHeight)[0]?.src||'');}if(im){try{im=new URL(im,location.href).href;}catch{}}pr=pr||g('#corePrice_feature_div .a-offscreen')||g('.a-price .a-offscreen')||q('meta[property="product:price:amount"]')||q('meta[property="og:price:amount"]')||document.querySelector('[itemprop="price"]')?.getAttribute('content')||document.querySelector('[itemprop="price"]')?.textContent?.trim()||'';const u=new URL(${shareUrlLiteral});u.searchParams.set('popup','1');u.searchParams.set('url',location.href);if(t)u.searchParams.set('title',t.slice(0,220));if(im&&/^https?:/i.test(im))u.searchParams.set('image',im);if(pr)u.searchParams.set('price',pr.slice(0,32));const w=420,h=360,l=Math.max(0,(screen.availLeft||0)+(screen.availWidth||1200)-w-24),y=(screen.availTop||0)+72;const win=window.open(u.toString(),'wishdeck_quick_add','popup=yes,width='+w+',height='+h+',left='+l+',top='+y);if(win&&win.focus)win.focus();else if(!win)location.href=u.toString();})();`;
}

export const DEFAULT_IOS_SHORTCUT_URL =
  "https://www.icloud.com/shortcuts/e0172a89d13341aa985a1d0ed7865e40";

export function sanitizeShortcutImportUrl(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveShortcutImportUrl(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return DEFAULT_IOS_SHORTCUT_URL;
  }
  if (/^(?:none|off|false|disabled)$/i.test(trimmed)) {
    return null;
  }
  return sanitizeShortcutImportUrl(trimmed);
}
