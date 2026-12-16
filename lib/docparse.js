const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const MAX_TEXT = 60000;

function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (_) {
    try {
      return new TextDecoder('gb18030').decode(buffer);
    } catch (_) {
      return buffer.toString('utf8');
    }
  }
}

function cleanup(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[\t ]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, MAX_TEXT);
}

function extOf(name) {
  return path.extname(String(name || '').toLowerCase());
}

function pythonBin() {
  const candidates = [
    process.env.PYTHON_BIN,
    '/usr/local/bin/python3',
    '/opt/homebrew/bin/python3',
    'python3',
  ].filter(Boolean);
  for (const bin of candidates) {
    const r = spawnSync(bin, ['-c', 'import zipfile, xml.etree.ElementTree'], { stdio: 'ignore' });
    if (r.status === 0) return bin;
  }
  return null;
}

function extractDocx(filePath) {
  const py = pythonBin();
  if (!py) throw Object.assign(new Error('解析 DOCX 需要本机 Python 3'), { status: 415 });
  const code = [
    'import sys, zipfile, xml.etree.ElementTree as ET',
    'ns="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"',
    'with zipfile.ZipFile(sys.argv[1]) as z:',
    '    root=ET.fromstring(z.read("word/document.xml"))',
    'out=[]',
    'for p in root.iter(ns+"p"):',
    '    t="".join(x.text or "" for x in p.iter(ns+"t")).strip()',
    '    if t: out.append(t)',
    'sys.stdout.write("\\n".join(out))',
  ].join('\n');
  const r = spawnSync(py, ['-c', code, filePath], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) {
    throw Object.assign(new Error(`DOCX 解析失败：${String(r.stderr || r.stdout || '').trim().slice(0, 200)}`), { status: 422 });
  }
  return cleanup(r.stdout);
}

function extractOdt(filePath) {
  const py = pythonBin();
  if (!py) throw Object.assign(new Error('解析 ODT 需要本机 Python 3'), { status: 415 });
  const code = [
    'import sys, zipfile, xml.etree.ElementTree as ET',
    'ns="{urn:oasis:names:tc:opendocument:xmlns:text:1.0}"',
    'with zipfile.ZipFile(sys.argv[1]) as z:',
    '    root=ET.fromstring(z.read("content.xml"))',
    'out=[]',
    'for p in root.iter(ns+"p"):',
    '    t="".join(p.itertext()).strip()',
    '    if t: out.append(t)',
    'sys.stdout.write("\\n".join(out))',
  ].join('\n');
  const r = spawnSync(py, ['-c', code, filePath], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) {
    throw Object.assign(new Error(`ODT 解析失败：${String(r.stderr || r.stdout || '').trim().slice(0, 200)}`), { status: 422 });
  }
  return cleanup(r.stdout);
}

function extractWithTextutil(filePath) {
  if (process.platform !== 'darwin') return '';
  const r = spawnSync('textutil', ['-convert', 'txt', '-stdout', filePath], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return r.status === 0 ? cleanup(r.stdout) : '';
}

function extractPdf(filePath) {
  const r = spawnSync('pdftotext', ['-layout', filePath, '-'], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (r.status !== 0) {
    throw Object.assign(new Error('解析 PDF 需要本机安装 pdftotext（poppler），或先把 PDF 另存为 TXT / DOCX 后上传'), { status: 415 });
  }
  return cleanup(r.stdout);
}

function cleanSrt(text) {
  return text
    .split(/\n+/)
    .filter((line) => !/^\s*\d+\s*$/.test(line))
    .filter((line) => !/^\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(line))
    .join('\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '');
}

/**
 * Extract plain text from an uploaded script document buffer.
 * Supported: txt / md / srt / docx / doc / rtf / odt and PDF when pdftotext exists.
 */
function extractDocument(fileName, buffer) {
  const safeName = String(fileName || '原稿.txt').replace(/[\u0000-\u001f]/g, '').slice(0, 160);
  const ext = extOf(safeName) || '.txt';
  const supported = ['.txt', '.md', '.markdown', '.srt', '.json', '.docx', '.doc', '.rtf', '.odt', '.pdf'];
  if (!supported.includes(ext)) {
    throw Object.assign(new Error(`暂不支持 ${ext} 文件，请上传 ${supported.join(' / ')}`), { status: 415 });
  }
  if (!buffer || !buffer.length) throw Object.assign(new Error('上传的文件为空'), { status: 400 });
  if (buffer.length > 25 * 1024 * 1024) throw Object.assign(new Error('文档超过 25MB 上限'), { status: 413 });

  let text = '';
  if (['.txt', '.md', '.markdown', '.json', '.srt'].includes(ext)) {
    if (buffer.includes(0) && ext !== '.json') {
      throw Object.assign(new Error('这看起来不是纯文本文件，请检查文件格式'), { status: 415 });
    }
    text = decodeText(buffer);
    if (ext === '.srt') text = cleanSrt(text);
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'microdolphin-doc-'));
    const tmpFile = path.join(tmpDir, `source${ext}`);
    try {
      fs.writeFileSync(tmpFile, buffer);
      if (ext === '.docx') text = extractDocx(tmpFile);
      else if (ext === '.odt') text = extractOdt(tmpFile);
      else if (ext === '.pdf') text = extractPdf(tmpFile);
      else text = extractWithTextutil(tmpFile);
      if (!text && (ext === '.doc' || ext === '.rtf')) {
        throw Object.assign(new Error(`${ext.toUpperCase()} 解析失败，请另存为 DOCX 或 TXT 后上传`), { status: 422 });
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
  text = cleanup(text);
  if (text.replace(/\s+/g, '').length < 8) {
    throw Object.assign(new Error('文档里没有提取到足够的剧本文字'), { status: 422 });
  }
  return { text, format: ext.slice(1), originalName: safeName, chars: text.length };
}

module.exports = { extractDocument, MAX_TEXT };
