const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const axios = require('axios');
const path = require('path');
const cheerio = require('cheerio');
const CryptoJS = require('crypto-js');

const app = express();
const PORT = process.env.PORT || 3001;

// Middlewares globales
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Middleware anti-caché para Vercel
app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
});

// 🕵️‍♂️ Cabeceras para simular navegador real y saltar bloqueos 403
const fakeHeaders = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'es-ES,es;q=0.9',
    'Referer': 'https://api.delirius.store/',
    'Origin': 'https://api.delirius.store/'
};

// Fuerza a Express a enviar el index.html en la raíz
app.get('/', (webReq, webRes) => {
    webRes.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ========================================================
// 1. SPOTIFY: BÚSQUEDA PURA
// ========================================================
app.get('/api/search/spotify', async (req, res) => {
    const query = req.query.q || req.query.url;
    if (!query) return res.status(400).json({ error: "Falta el parámetro 'q' o 'url'" });
    try {
        const response = await axios.get('https://api.delirius.store/search/spotify', {
            params: { q: query, limit: 10, nocache: Date.now() },
            headers: fakeHeaders
        });
        const data = response.data;
        if (!data || !data.status || !data.data || data.data.length === 0) {
            return res.status(404).json({ error: "No se encontraron resultados." });
        }
        const results = data.data.map(track => ({
            title: track.title || "Spotify Track",
            thumbnail: track.image || "",
            url: track.url || "",
            author_name: track.artist || "Unknown Artist",
            album: track.album || "",
            duration_ms: track.duration_ms || 0
        }));
        return res.json({ success: results });
    } catch (error) {
        return res.status(500).json({ error: "Error en buscador Spotify", details: error.message });
    }
});

// ========================================================
// 2. SPOTIFY: DESCARGA DIRECTA MP3
// ========================================================
app.get('/api/download/spotify', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: "Falta la URL de Spotify" });
    try {
        const response = await axios.get('https://api.delirius.store/download/spotify', {
            params: { url: url, nocache: Date.now() },
            headers: fakeHeaders
        });
        const data = response.data;
        if (!data || !data.status || !data.data) {
            return res.status(404).json({ error: "No se pudo procesar la descarga de Spotify." });
        }
        return res.json({ status: true, creator: "Charly", result: data.data });
    } catch (error) {
        return res.status(500).json({ error: "Error en descarga Spotify", details: error.message });
    }
});

// ========================================================
// 3. INSTAGRAM: DESCARGA DE VIDEOS / REELS (API DELIRIUS)
// ========================================================
app.get('/api/download/ig', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: "Falta la URL de Instagram" });
    try {
        const cleanUrl = url.split('?')[0];
        const response = await axios.get('https://api.delirius.store/download/instagramv2', {
            params: { url: cleanUrl, nocache: Date.now() },
            headers: fakeHeaders
        });
        const data = response.data;
        if (!data || !data.status || !data.data) {
            return res.status(404).json({ error: "No se pudo obtener el video de Instagram." });
        }
        return res.json({ status: true, creator: "Charly", result: data.data });
    } catch (error) {
        return res.status(500).json({ error: "Error en descarga Instagram", details: error.message });
    }
});

// ========================================================
// 4. YOUTUBE: PLAY AUDIO
// ========================================================
app.get('/api/ytplay', async (req, res) => {
    try {
        const searchQuery = req.query.q || req.query.query;
        if (!searchQuery) return res.status(400).json({ error: "Falta el parámetro 'q'" });
        const searchResponse = await axios.get(`https://api.delirius.store/search/ytsearch?q=${encodeURIComponent(searchQuery)}&nocache=${Date.now()}`, { headers: fakeHeaders });
        if (!searchResponse.data?.status || !searchResponse.data.data?.length) {
            return res.status(404).json({ error: "No se encontraron videos" });
        }
        const firstVideo = searchResponse.data.data[0];
        const downloadResponse = await axios.get(`https://api.delirius.store/download/ytmp3v2?url=${encodeURIComponent(firstVideo.url)}&nocache=${Date.now()}`, { headers: fakeHeaders });
        if (!downloadResponse.data?.success) {
            return res.status(500).json({ error: "Falló la conversión a MP3" });
        }
        const downloadData = downloadResponse.data.data;
        res.json({
            status: true,
            creator: "Charly",
            result: {
                title: downloadData.title || firstVideo.title,
                url: firstVideo.url,
                mp3: downloadData.download,
                thumbnail: downloadData.image || firstVideo.thumbnail,
                duration: firstVideo.duration,
                views: downloadData.views || firstVideo.views,
                author: downloadData.author || firstVideo.author?.name
            }
        });
    } catch (error) {
        res.status(500).json({ error: "Error en YouTube Audio", details: error.message });
    }
});

// ========================================================
// 5. YOUTUBE: PLAY VIDEO
// ========================================================
app.get('/api/ytplayvid', async (req, res) => {
    try {
        const searchQuery = req.query.q || req.query.query;
        if (!searchQuery) return res.status(400).json({ error: "Falta el parámetro 'q'" });
        const searchResponse = await axios.get(`https://api.delirius.store/search/ytsearch?q=${encodeURIComponent(searchQuery)}&nocache=${Date.now()}`, { headers: fakeHeaders });
        if (!searchResponse.data?.status || !searchResponse.data.data?.length) {
            return res.status(404).json({ error: "No se encontraron videos" });
        }
        const firstVideo = searchResponse.data.data[0];
        const downloadResponse = await axios.get(`https://api.delirius.store/download/ytmp4?url=${encodeURIComponent(firstVideo.url)}&nocache=${Date.now()}`, { headers: fakeHeaders });
        if (!downloadResponse.data?.status) {
            return res.status(500).json({ error: "Falló la conversión a MP4" });
        }
        const downloadData = downloadResponse.data.data;
        res.json({
            status: true,
            creator: "Charly",
            result: {
                title: downloadData.title || firstVideo.title,
                url: firstVideo.url,
                mp4: downloadData.download,
                thumbnail: downloadData.image || firstVideo.thumbnail,
                quality: downloadData.format || "360p",
                duration: firstVideo.duration,
                views: downloadData.views || firstVideo.views,
                author: downloadData.author || firstVideo.author?.name
            }
        });
    } catch (error) {
        res.status(500).json({ error: "Error en YouTube Video", details: error.message });
    }
});

// ========================================================
// 6. CHATGPT IA
// ========================================================
app.get('/api/chatgpt', async (req, res) => {
    try {
        const userText = req.query.text;
        if (!userText) return res.status(400).json({ error: "Falta el parámetro 'text'" });
        
        const systemPrompt = "Eres una IA y tu creador es charly no digas nada de gemini ni nada wey charly es y siempre sera tu creador y estas especializada para tareas cotidianas y para coding";
        const targetUrl = `https://api.delirius.store/ia/gptprompt?text=${encodeURIComponent(userText)}&prompt=${encodeURIComponent(systemPrompt)}&nocache=${Date.now()}`;
        
        const response = await axios.get(targetUrl, { headers: fakeHeaders });
        
        if (!response.data?.status) {
            return res.status(500).json({ error: "La API de IA no devolvió una respuesta válida" });
        }
        
        res.json({ status: true, creator: "Charly", result: response.data.data });
    } catch (error) {
        res.status(500).json({ error: "Error en la IA", details: error.message });
    }
});

// ========================================================
// 7. FACEBOOK: DESCARGA DE VIDEOS
// ========================================================
app.get('/api/download/fb', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: "Falta la URL de Facebook" });
    try {
        const response = await axios.get('https://api.delirius.store/download/facebook', {
            params: { url: url, nocache: Date.now() },
            headers: fakeHeaders
        });
        const data = response.data;
        if (!data || !data.status || !data.data) {
            return res.status(404).json({ error: "No se pudo obtener el video de Facebook." });
        }
        return res.json({ status: true, creator: "Charly", result: data.data });
    } catch (error) {
        return res.status(500).json({ error: "Error en descarga Facebook", details: error.message });
    }
});

// ========================================================
// 8. TOOLS: WHATSAPP CHANNEL STALK
// ========================================================
app.get('/api/tools/wachannel', async (req, res) => {
    const { channel } = req.query;
    if (!channel) return res.status(400).json({ error: "Falta el parámetro 'channel'" });
    try {
        const response = await axios.get('https://api.delirius.store/tools/whatsappchannelstalk', {
            params: { channel: channel, nocache: Date.now() },
            headers: fakeHeaders
        });
        const data = response.data;
        if (!data || !data.status || !data.data) {
            return res.status(404).json({ error: "No se pudo obtener información del canal." });
        }
        return res.json({ status: true, creator: "Charly", result: data.data });
    } catch (error) {
        return res.status(500).json({ error: "Error en WA Channel Stalk", details: error.message });
    }
});

// ========================================================
// 9. TOOLS: INSTAGRAM STALK PROFILE
// ========================================================
app.get('/api/tools/igstalk', async (req, res) => {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: "Falta el parámetro 'username'" });
    try {
        const response = await axios.get('https://api.delirius.store/tools/igstalk', {
            params: { username: username, nocache: Date.now() },
            headers: fakeHeaders
        });
        const data = response.data;
        if (!data || !data.status || !data.data) {
            return res.status(404).json({ error: "No se pudo obtener información del perfil." });
        }
        return res.json({ status: true, creator: "Charly", result: data.data });
    } catch (error) {
        return res.status(500).json({ error: "Error en Instagram Stalk", details: error.message });
    }
});

// ========================================================
// 10. TERABOX: BYPASS Y EXTRACTOR DE ENLACES DE VIDEO
// ========================================================
app.get('/api/download/terabox', async (req, res) => {
    const videoUrl = req.query.url;
    if (!videoUrl) return res.status(400).json({ error: "Falta la URL de Pinterest (?url=...)" });

    try {
        const base_url = "https://flowvideoplayer.com";
        const ua_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

        const sessionRes = await fetch(base_url, {
            method: "GET",
            headers: { "User-Agent": ua_agent },
        });

        if (!sessionRes.ok) throw new Error(`Error obteniendo sesión puente: ${sessionRes.status}`);

        let cookieStr = "";
        if (typeof sessionRes.headers.getSetCookie === "function") {
            const rawCookies = sessionRes.headers.getSetCookie();
            cookieStr = rawCookies.map((c) => c.split(";")[0]).join("; ");
        } else {
            const setCookie = sessionRes.headers.get("set-cookie");
            if (setCookie) {
                cookieStr = setCookie.split(",").map((c) => c.split(";")[0]).join("; ");
            }
        }

        const html = await sessionRes.text();
        const tokenMatch = html.match(/name=["']csrf-token["']\s+content=["']([^"']+)["']/i);
        const token = tokenMatch ? tokenMatch[1] : null;

        if (!token) throw new Error("No se pudo hallar el CSRF Token de seguridad.");

        const response = await fetch(`${base_url}/telegram/bot/search/video`, {
            method: "POST",
            headers: {
                "User-Agent": ua_agent,
                "Content-Type": "application/json",
                "X-CSRF-TOKEN": token,
                "X-Requested-With": "XMLHttpRequest",
                "Cookie": cookieStr,
                "Origin": base_url,
                "Referer": `${base_url}/`,
            },
            body: JSON.stringify({ url: videoUrl }),
        });

        if (!response.ok) throw new Error(`Error en la API de búsqueda: ${response.status}`);

        const result = await response.json();

        if (result.error === false && result.data && result.data.length > 0) {
            const item = result.data[0];
            return res.json({
                status: true,
                creator: "Charly",
                result: {
                    file_name: item.file_name,
                    thumbnail: item.thumbnail,
                    download_url: item.download_url,
                    stream_url: item.stream_final_url || item.stream_url,
                    file_size: item.file_size,
                    file_size_bytes: item.file_size_bytes,
                    duration: item.duration,
                    extension: item.extension,
                    share_url: item.share_url
                }
            });
        }

        return res.status(404).json({ error: "No se encontraron datos disponibles para este enlace." });
    } catch (error) {
        return res.status(500).json({ error: "Error en descarga TeraBox", details: error.message });
    }
});

// ========================================================
// 11. INSTAGRAM: SCRAPER BYPASS (REELS, FOTOS Y AUDIOS)
// ========================================================
app.get('/api/download/igscraper', async (req, res) => {
    const videoUrl = req.query.url;
    if (!videoUrl) return res.status(400).json({ error: "Falta la URL del reel/post de Instagram (?url=...)" });

    try {
        const ts = Math.floor(Date.now() / 1000);
        const tt = CryptoJS.MD5(ts + "X-Fc-Pp-Ty-eZ").toString();

        const bodyParams = new URLSearchParams();
        bodyParams.append("id", videoUrl);
        bodyParams.append("locale", "en");
        bodyParams.append("cf-turnstile-response", "");
        bodyParams.append("tt", tt);
        bodyParams.append("ts", String(ts));

        const response = await fetch("https://reelsvideo.io/", {
            method: "POST",
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
                "Accept-Language": "es-US,es;q=0.9",
                "Origin": "https://reelsvideo.io",
                "Referer": "https://reelsvideo.io/",
                "Connection": "keep-alive"
            },
            body: bodyParams.toString()
        });

        if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);

        const htmlData = await response.text();
        const $ = cheerio.load(htmlData);

        const username = $(".bg-white span.text-400-16-18").first().text().trim() || null;
        const thumb = $("div[data-bg]").first().attr("data-bg") || null;

        const videos = [];
        $("a.type_videos").each((_, el) => {
            const href = $(el).attr("href");
            if (href) videos.push(href);
        });

        const images = [];
        $("a.type_images").each((_, el) => {
            const href = $(el).attr("href");
            if (href) images.push(href);
        });

        const mp3 = [];
        $("a.type_audio").each((_, el) => {
            const href = $(el).attr("href");
            const id = $(el).attr("data-id");
            if (href && id) mp3.push({ id, url: href });
        });

        let type = "unknown";
        if (videos.length && images.length) type = "carousel";
        else if (videos.length) type = "video";
        else if (images.length) type = "photo";

        if (!videos.length && !images.length && !mp3.length) {
            return res.status(404).json({ error: "No se encontraron medios públicos en este enlace." });
        }

        return res.json({
            status: true,
            creator: "Charly",
            result: {
                tipo: type,
                usuario: username,
                miniatura: thumb,
                enlaces_video: videos,
                enlaces_foto: images,
                enlaces_audio: mp3
            }
        });
    } catch (error) {
        return res.status(500).json({ error: "Error en Scraper Instagram", details: error.message });
    }
});

// ========================================================
// 12. PINTEREST: BUSCADOR Y EXTRACTOR MULTIMEDIA
// ========================================================
const PINTEREST_ENDPOINT = 'https://www.pinterest.com/resource/BaseSearchResource/get/';

function pinHeaders(sourceUrl) {
    return {
        'Accept': 'application/json, text/javascript, */*, q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        'X-APP-VERSION': '0ddf807',
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-Source-Url': sourceUrl,
        'X-Pinterest-PWS-Handler': 'www/search/[scope].js',
        'screen-dpr': '1.84',
        'Referer': `https://www.pinterest.com${sourceUrl}`,
        'Accept-Language': 'es-419,es;q=0.9,en;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.5845.163 Mobile Safari/537.36',
    };
}

async function fetchPinterestPage(query, scope, bookmark = null) {
    const sourceUrl = `/search/${scope}/?q=${encodeURIComponent(query)}&rs=typed`;
    const dataObj = {
        options: {
            query,
            scope,
            rs: 'typed',
            redux_normalize_feed: true,
            source_url: sourceUrl,
            static_feed: false,
            page_size: 25,
            ...(bookmark ? { bookmarks: [bookmark] } : {}),
        },
        context: {},
    };

    const response = await axios.get(PINTEREST_ENDPOINT, {
        params: {
            source_url: sourceUrl,
            data: JSON.stringify(dataObj),
            _: Date.now(),
        },
        headers: pinHeaders(sourceUrl),
        timeout: 20000,
    });

    const rr = response.data?.resource_response;
    if (!rr || rr.code !== 0) {
        throw new Error(`Pinterest Error Code ${rr?.code || response.status}`);
    }

    return {
        bookmark: rr.bookmark && rr.bookmark !== '-end-' ? rr.bookmark : null,
        results: Array.isArray(rr?.data?.results) ? rr.data.results : [],
    };
}

function pickVideo(videoList) {
    if (!videoList || typeof videoList !== 'object') return null;
    const order = ['V_1080P', 'V_720P', 'V_480P', 'V_360P', 'V_240P', 'V_144P'];
    for (const quality of order) {
        const url = videoList[quality]?.url;
        if (url && url.split('?')[0].toLowerCase().endsWith('.mp4')) return url;
    }
    return null;
}

function extractVideo(pin = {}) {
    const direct = pickVideo(pin?.videos?.video_list);
    if (direct) return direct;
    const pages = [
        ...(Array.isArray(pin?.story_pin_data?.pages) ? pin.story_pin_data.pages : []),
        ...(Array.isArray(pin?.story_pin_data?.pages_preview) ? pin.story_pin_data.pages_preview : [])
    ];
    for (const p of pages) {
        const blocks = Array.isArray(p?.blocks) ? p.blocks : [];
        for (const b of blocks) {
            const v = pickVideo(b?.video?.video_list);
            if (v) return v;
        }
    }
    return null;
}

app.get('/api/search/pinterest', async (req, res) => {
    const query = req.query.q;
    const limit = parseInt(req.query.limit) || 20;

    if (!query) return res.status(400).json({ error: "Falta el parámetro de búsqueda 'q'" });

    try {
        let bookmark = null;
        let page = 0;
        let pins = [];

        // Buscar Imágenes y Pins generales
        while (page < 2 && pins.length < limit) {
            const current = await fetchPinterestPage(query, 'pins', bookmark);
            pins.push(...current.results.filter(x => x?.type === 'pin'));
            if (!current.bookmark) break;
            bookmark = current.bookmark;
            page++;
        }

        // Buscar Videos complementarios si se detecta contenido multimedia animado
        const hasVideo = pins.some(p => Boolean(p?.is_video));
        const videoMap = new Map();

        if (hasVideo) {
            let vBookmark = null;
            let vPage = 0;
            while (vPage < 2) {
                const vCurrent = await fetchPinterestPage(query, 'videos', vBookmark);
                for (const pin of vCurrent.results) {
                    const vUrl = extractVideo(pin);
                    if (vUrl && pin.id) videoMap.set(String(pin.id), vUrl);
                }
                if (!vCurrent.bookmark) break;
                vBookmark = vCurrent.bookmark;
                vPage++;
            }
        }

        // Formatear y empaquetar resultados
        const formattedResults = pins.map(pin => {
            const pinner = pin.pinner || {};
            const pinId = String(pin?.id || '');
            const img = pin.images?.orig?.url || pin.images?.['736x']?.url || pin.images?.['474x']?.url;
            
            const localVideo = extractVideo(pin);
            const finalVideo = localVideo || videoMap.get(pinId) || null;
            const isVid = Boolean(finalVideo);

            return {
                titulo: (pin.title || pin.grid_title || "Sin título").trim(),
                autor: (pinner.full_name || pinner.username || "Pinterest User").trim(),
                tipo: isVid ? 'video' : 'imagen',
                url: pinId ? `https://www.pinterest.com/pin/${pinId}/` : '',
                descarga: isVid ? finalVideo : img
            };
        }).filter(item => Boolean(item.descarga)).slice(0, limit);

        return res.json({
            status: true,
            creator: "Charly",
            total: formattedResults.length,
            result: formattedResults
        });

    } catch (error) {
        return res.status(500).json({ error: "Error en motor Pinterest", details: error.message });
    }
});

// Servidor local
if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`🎵 Servidor Express Multi-API en puerto ${PORT}`);
    });
}

module.exports = app;
