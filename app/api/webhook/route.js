// webhook_representante.js

import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { NextResponse } from 'next/server';

// === Função para normalizar strings ===
function normalizar(texto) {
  if (!texto || typeof texto !== 'string') return '';
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[,\-]/g, '')
    .toLowerCase()
    .trim();
}

// === Mapeamento de estados ===
const MAPA_ESTADOS = {
  rs: 'rio grande do sul',
  sc: 'santa catarina',
  pr: 'parana',
};

// === Carregar e processar CSV uma vez ===
const filePath = path.join(process.cwd(), 'public', 'REPRESENTANTE_TODOS.csv');
const fileContent = fs.readFileSync(filePath, 'utf-8');
const registros = parse(fileContent, {
  columns: true,
  skip_empty_lines: true,
});

// Criar campo de busca normalizado
registros.forEach((row) => {
  const cidade = normalizar(row['NM_MUNICIP']);
  const estadoSigla = normalizar(row['ESTADO']);
  const estado = MAPA_ESTADOS[estadoSigla] || estadoSigla;
  row._chave_busca = `${cidade} ${estado}`;
});

// === Similaridade simples (Levenshtein) ===
function similaridade(a, b) {
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + custo
      );
    }
  }
  const dist = dp[m][n];
  return 1 - dist / Math.max(m, n);
}

// === Buscar cidade mais semelhante ===
function buscarRepresentante(input) {
  const entrada = normalizar(input);
  let melhor = null;
  let maiorScore = 0;

  for (const row of registros) {
    const score = similaridade(entrada, row._chave_busca);
    if (score > maiorScore) {
      maiorScore = score;
      melhor = row;
    }
  }

  if (melhor && maiorScore >= 0.6) {
    return {
      cidade: melhor['NM_MUNICIP'],
      estado: melhor['ESTADO'],
      representante: melhor['REPRESENTANTE'],
      celular: melhor['CELULAR'] || 'não informado',
      similaridade: `${(maiorScore * 100).toFixed(1)}%`
    };
  } else {
    return { erro: 'Cidade/estado não encontrados.' };
  }
}

// === Handler do Webhook Vercel ===
export async function POST(req) {
  const body = await req.json();
  const entrada = body?.mensagem || body?.cidade_estado;

  if (!entrada) {
    return NextResponse.json({ erro: 'Informe a cidade e estado.' }, { status: 400 });
  }

  const resultado = buscarRepresentante(entrada);
  return NextResponse.json(resultado);
}
