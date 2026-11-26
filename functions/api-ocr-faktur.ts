import { GoogleGenerativeAI } from 'npm:@google/generative-ai@latest';

export default async function(req: Request): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });

  try {
    const { publicUrl } = await req.json();
    if (!publicUrl) throw new Error('publicUrl required');

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) throw new Error('GEMINI_API_KEY not configured');

    // 1. Fetch image from public URL
    const imgResponse = await fetch(publicUrl);
    if (!imgResponse.ok) throw new Error('Gagal mengunduh gambar');
    const arrayBuffer = await imgResponse.arrayBuffer();
    
    // safe base64 encode
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    const base64Image = btoa(binary);
    
    let mimeType = imgResponse.headers.get('content-type') || 'application/pdf';
    if (mimeType.includes('octet-stream')) {
      mimeType = 'application/pdf';
    }

    // 2. Call Gemini API
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel(
      { model: "gemini-2.5-flash" },
      { apiVersion: "v1" }
    );

    const prompt = "Extract the 17-digit 'Nomor Faktur Pajak' from this image. Return ONLY the 17 numbers continuously without any dots, hyphens, or spaces (e.g. 04002600238140279). Do not include any other text. Double check that you have extracted exactly 17 digits.";
    const imagePart = {
      inlineData: {
        data: base64Image,
        mimeType
      }
    };

    const result = await model.generateContent([prompt, imagePart]);
    let extractedNumber = result.response.text().trim();

    // sanitize to only numbers, strictly removing any dots, dashes, or spaces
    extractedNumber = extractedNumber.replace(/\D/g, '');
    
    // As per user request, only return the last 8 digits of the Faktur Pajak
    if (extractedNumber.length >= 8) {
      extractedNumber = extractedNumber.slice(-8);
    }
    return new Response(JSON.stringify({ data: { nomor: extractedNumber } }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
