import { describe, expect, it } from "vitest";
import { extractMetadataFromHtml, parsePrice } from "@/lib/scraper";

describe("Price parsing", () => {
  it("parses USD, GBP, EUR, and numeric inputs cleanly", () => {
    expect(parsePrice("$49.99")).toEqual({
      priceText: "$49.99",
      priceCents: 4999,
      currency: "USD",
    });
    expect(parsePrice("£24.50")).toEqual({
      priceText: "£24.50",
      priceCents: 2450,
      currency: "GBP",
    });
    expect(parsePrice("€19,99")).toEqual({
      priceText: "€19.99",
      priceCents: 1999,
      currency: "EUR",
    });
    expect(parsePrice("$1,299.00")).toEqual({
      priceText: "$1299.00",
      priceCents: 129900,
      currency: "USD",
    });
    expect(parsePrice(42.5, "USD")).toEqual({
      priceText: "$42.50",
      priceCents: 4250,
      currency: "USD",
    });
  });
});

describe("HTML metadata scraper", () => {
  it("extracts JSON-LD Product schema inside @graph with AggregateOffer", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta property="og:site_name" content="AudioStore" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@graph": [
                { "@type": "WebPage", "name": "Ignored page" },
                {
                  "@type": "Product",
                  "name": "Keychron Q1 Pro Keyboard",
                  "image": [
                    "/images/q1-main.jpg",
                    "https://cdn.audiostore.com/q1-side.png"
                  ],
                  "offers": {
                    "@type": "AggregateOffer",
                    "lowPrice": "199.00",
                    "priceCurrency": "USD"
                  }
                }
              ]
            }
          </script>
        </head>
        <body></body>
      </html>
    `;

    const meta = extractMetadataFromHtml(
      html,
      new URL("https://audiostore.com/products/q1-pro")
    );

    expect(meta.title).toBe("Keychron Q1 Pro Keyboard");
    expect(meta.priceText).toBe("$199.00");
    expect(meta.priceCents).toBe(19900);
    expect(meta.storeName).toBe("AudioStore");
    expect(meta.imageUrl).toBe("https://audiostore.com/images/q1-main.jpg");
    expect(meta.imageCandidates).toEqual([
      "https://audiostore.com/images/q1-main.jpg",
      "https://cdn.audiostore.com/q1-side.png",
    ]);
    expect(meta.partial).toBe(false);
  });

  it("extracts Open Graph metadata and strips store suffixes", () => {
    const html = `
      <html>
        <head>
          <meta property="og:site_name" content="Target" />
          <meta property="og:title" content="Ceramic Pour-Over Dripper - Target" />
          <meta property="og:image:secure_url" content="https://img.target.com/dripper.webp" />
          <meta property="product:price:amount" content="34.95" />
          <meta property="product:price:currency" content="USD" />
        </head>
      </html>
    `;

    const meta = extractMetadataFromHtml(
      html,
      new URL("https://www.target.com/p/dripper")
    );

    expect(meta.title).toBe("Ceramic Pour-Over Dripper");
    expect(meta.imageUrl).toBe("https://img.target.com/dripper.webp");
    expect(meta.priceCents).toBe(3495);
    expect(meta.partial).toBe(false);
  });

  it("extracts Amazon-specific product markup", () => {
    const html = `
      <html>
        <head><title>Amazon.com : Espresso Scale</title></head>
        <body>
          <span id="productTitle">  Timemore Black Mirror Basic 2 Scale  </span>
          <img id="landingImage" data-old-hires="https://m.media-amazon.com/images/I/scale-hires.jpg" src="https://m.media-amazon.com/images/I/scale-low.jpg" />
          <span class="a-price"><span class="a-offscreen">$68.00</span></span>
        </body>
      </html>
    `;

    const meta = extractMetadataFromHtml(
      html,
      new URL("https://www.amazon.com/dp/B099999999")
    );

    expect(meta.title).toBe("Timemore Black Mirror Basic 2 Scale");
    expect(meta.imageUrl).toBe(
      "https://m.media-amazon.com/images/I/scale-hires.jpg"
    );
    expect(meta.priceText).toBe("$68.00");
    expect(meta.priceCents).toBe(6800);
    expect(meta.storeName).toBe("Amazon");
    expect(meta.partial).toBe(false);
  });

  it("falls back gracefully on bot walls / CAPTCHAs", () => {
    const html = `
      <html>
        <head><title>Robot Check</title></head>
        <body><p>Enter the characters you see below</p></body>
      </html>
    `;

    const meta = extractMetadataFromHtml(
      html,
      new URL("https://www.amazon.com/sony-noise-canceling-headphones/dp/B0863TXGM3")
    );

    expect(meta.partial).toBe(true);
    expect(meta.title).toBe("Sony Noise Canceling Headphones");
    expect(meta.imageUrl).toBe("");
    expect(meta.storeName).toBe("Amazon");
  });

  it("extracts modern Amazon whole+fraction price, twister price, and embedded hiRes gallery images", () => {
    const html = `
      <html>
        <head><title>Amazon.com: Sony WH-1000XM5</title></head>
        <body>
          <span id="productTitle">Sony WH-1000XM5 Wireless Headphones</span>
          <div id="corePriceDisplay_desktop_feature_div">
            <span class="a-price">
              <span class="a-offscreen"></span>
              <span class="a-price-symbol">$</span>
              <span class="a-price-whole">239<span class="a-price-decimal">.</span></span>
              <span class="a-price-fraction">99</span>
            </span>
          </div>
          <script>
            var data = {
              "colorImages": { "initial": [{ "hiRes": "https://m.media-amazon.com/images/I/61O3iMlnJIL._AC_SL1500_.jpg" }] }
            };
          </script>
        </body>
      </html>
    `;

    const meta = extractMetadataFromHtml(
      html,
      new URL("https://www.amazon.com/dp/B09XS7JWHH")
    );

    expect(meta.title).toBe("Sony WH-1000XM5 Wireless Headphones");
    expect(meta.priceText).toBe("$239.99");
    expect(meta.priceCents).toBe(23999);
    expect(meta.imageUrl).toBe(
      "https://m.media-amazon.com/images/I/61O3iMlnJIL._AC_SL1500_.jpg"
    );
    expect(meta.storeName).toBe("Amazon");
    expect(meta.partial).toBe(false);
  });

  it("detects Amazon validateCaptcha form markers as partial bot wall", () => {
    const html = `
      <html>
        <head><title>Amazon.com</title></head>
        <body><form action="/errors/validateCaptcha"></form></body>
      </html>
    `;

    const meta = extractMetadataFromHtml(
      html,
      new URL("https://www.amazon.com/dp/B09XS7JWHH")
    );

    expect(meta.partial).toBe(true);
    expect(meta.imageUrl).toBe("");
  });
});
