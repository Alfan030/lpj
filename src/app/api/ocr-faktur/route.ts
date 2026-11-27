import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    if (!claimsData?.claims) {
      return NextResponse.json({ error: 'Sesi tidak valid atau belum masuk.' }, { status: 401 });
    }

    const { publicUrl } = await req.json();
    if (!publicUrl) {
      return NextResponse.json({ error: 'URL berkas wajib disertakan.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY belum dikonfigurasi pada server untuk fitur OCR otomatis.' },
        { status: 500 }
      );
    }

    const imgResponse = await fetch(publicUrl);
    if (!imgResponse.ok) {
      return NextResponse.json({ error: 'Gagal mengunduh berkas Faktur Pajak.' }, { status: 400 });
    }

    const arrayBuffer = await imgResponse.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString('base64');

    let mimeType = imgResponse.headers.get('content-type') || 'application/pdf';
    if (mimeType.includes('octet-stream')) {
      mimeType = 'application/pdf';
    }

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Extract the 17-digit 'Nomor Faktur Pajak' from this document. Return ONLY the 17 digits continuously without dots, hyphens, or spaces. Do not include any other text.",
                },
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
        }),
      }
    );

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text();
      return NextResponse.json(
        { error: `Layanan OCR gagal memproses berkas (${geminiRes.status}): ${errBody}` },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText: string =
      geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';

    let extractedNumber = rawText.replace(/\D/g, '');
    if (extractedNumber.length >= 8) {
      extractedNumber = extractedNumber.slice(-8);
    }

    return NextResponse.json({ data: { nomor: extractedNumber } });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Terjadi kesalahan saat membaca berkas Faktur Pajak.' },
      { status: 500 }
    );
  }
}
