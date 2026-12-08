// PDF text extraction, repository cross-check, and stylometric plagiarism analyzer

(function () {
  const MAX_PDF_PAGES = 60;
  const ACADEMIC_BOILERPLATE = [
    'this research presents',
    'this study investigates',
    'in this paper we',
    'the proposed system',
    'in order to',
    'it is important to note',
    'plays a crucial role',
    'on the other hand',
    'in recent years',
    'rapid growth of',
    'modern society',
    'exponential growth',
    'state of the art',
    'state-of-the-art',
    'a wide range of',
    'furthermore',
    'moreover',
    'in conclusion',
    'the results show that',
    'according to the results',
    'significant improvement',
    'traditional methods',
    'has proven inadequate',
    'due to the fact that',
    'needless to say',
    'as a matter of fact',
    'last but not least',
    'all in all',
    'it is worth mentioning',
    'with the advent of',
    'in the modern era',
    'wide variety of'
  ];

  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  let currentUser = null;
  let currentRole = 'student';
  let accessibleTheses = [];
  let comparisonPool = [];
  let activeThesisId = null;
  let activeSourceLabel = '';
  let activePageCount = 0;

  function getHistoryKey() {
    return 'tv_plag_history_' + currentUser.id;
  }

  function readHistory() {
    try {
      const raw = localStorage.getItem(getHistoryKey());
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function writeHistory(items) {
    localStorage.setItem(getHistoryKey(), JSON.stringify(items.slice(0, 15)));
  }

  function countTextStats(text) {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/) : [];
    const sentences = trimmed
      ? trimmed.split(/[.!?]+/).map(function (s) { return s.trim(); }).filter(Boolean)
      : [];
    return {
      chars: text.length,
      words: words.length,
      wordTokens: words,
      sentences: sentences.length
    };
  }

  function updateCounter() {
    const textarea = document.getElementById('plag-textarea');
    const label = document.getElementById('text-stats-label');
    if (!textarea || !label) return;
    const stats = countTextStats(textarea.value);
    const pagePart = activePageCount > 0 ? ' \u00b7 ' + activePageCount + ' page(s)' : '';
    label.textContent =
      stats.chars + ' characters \u00b7 ' +
      stats.words + ' words \u00b7 ' +
      stats.sentences + ' sentences' + pagePart;
  }

  function setExtractStatus(message, isError) {
    const el = document.getElementById('pdf-extract-status');
    if (!el) return;
    el.textContent = message;
    el.style.color = isError ? 'var(--danger-text)' : 'var(--text-muted)';
  }

  async function extractTextFromPdfBuffer(arrayBuffer, onProgress) {
    if (!window.pdfjsLib) {
      throw new Error('PDF reader library failed to load.');
    }

    const loadingTask = window.pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const pageTexts = [];

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum += 1) {
      if (typeof onProgress === 'function') {
        onProgress(pageNum, pagesToRead, totalPages);
      }
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines = [];
      let currentLine = [];
      let lastY = null;

      textContent.items.forEach(function (item) {
        const str = item.str || '';
        const y = item.transform ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.length) lines.push(currentLine.join(' ').trim());
          currentLine = [];
        }
        if (str.trim()) currentLine.push(str.trim());
        lastY = y;
      });
      if (currentLine.length) lines.push(currentLine.join(' ').trim());

      const joined = lines.filter(Boolean).join('\n');
      if (joined) pageTexts.push(joined);
    }

    return {
      text: pageTexts.join('\n\n').trim(),
      totalPages: totalPages,
      pagesRead: pagesToRead
    };
  }

  function normalizeTokens(text) {
    return (text || '')
      .toLowerCase()
      .split(/\s+/)
      .map(function (w) { return w.replace(/[^a-z0-9-]/g, ''); })
      .filter(Boolean);
  }

  function buildShingles(tokens, size) {
    const set = new Set();
    for (let i = 0; i <= tokens.length - size; i += 1) {
      set.add(tokens.slice(i, i + size).join(' '));
    }
    return set;
  }

  function findRepositoryMatches(tokens, excludeId) {
    if (tokens.length < 4 || !comparisonPool.length) return [];

    const inputShingles = buildShingles(tokens, 4);
    if (!inputShingles.size) return [];

    const matches = [];
    comparisonPool.forEach(function (other) {
      if (excludeId && other.id === excludeId) return;
      const otherText = [other.title || '', other.abstract || '', other.keywords || ''].join(' ');
      const otherTokens = normalizeTokens(otherText);
      if (otherTokens.length < 4) return;

      const otherShingles = buildShingles(otherTokens, 4);
      const shared = [];
      inputShingles.forEach(function (gram) {
        if (otherShingles.has(gram)) shared.push(gram);
      });

      if (shared.length > 0) {
        const overlapPct = Math.min(100, Math.round((shared.length / Math.max(1, Math.min(inputShingles.size, otherShingles.size))) * 100));
        matches.push({
          id: other.id,
          title: other.title || 'Untitled Thesis',
          author: other.owner?.name || 'Student',
          year: other.year || '',
          overlapPct: overlapPct,
          sharedCount: shared.length,
          snippets: shared.slice(0, 4)
        });
      }
    });

    matches.sort(function (a, b) { return b.overlapPct - a.overlapPct; });
    return matches.slice(0, 5);
  }

  function analyzeTextLocally(text) {
    const stats = countTextStats(text);
    const lower = text.toLowerCase();
    const normalizedTokens = normalizeTokens(text);

    const uniqueTokens = new Set(normalizedTokens);
    const lexicalDiversity = normalizedTokens.length
      ? uniqueTokens.size / normalizedTokens.length
      : 0;

    // Detect repeated 4-word sequences inside the submitted text
    const ngramCounts = {};
    const repeatedNgrams = [];
    for (let i = 0; i <= normalizedTokens.length - 4; i += 1) {
      const gram = normalizedTokens.slice(i, i + 4).join(' ');
      ngramCounts[gram] = (ngramCounts[gram] || 0) + 1;
      if (ngramCounts[gram] === 2) {
        repeatedNgrams.push(gram);
      }
    }

    // Detect repeated non-trivial words for very short inputs
    const wordFreq = {};
    let repeatedWords = 0;
    normalizedTokens.forEach(function (tok) {
      if (tok.length < 4) return;
      wordFreq[tok] = (wordFreq[tok] || 0) + 1;
      if (wordFreq[tok] === 3) repeatedWords += 1;
    });

    const matchedPhrases = ACADEMIC_BOILERPLATE.filter(function (phrase) {
      return lower.includes(phrase);
    });

    const repoMatches = findRepositoryMatches(normalizedTokens, activeThesisId);
    const topRepoOverlap = repoMatches.length ? repoMatches[0].overlapPct : 0;

    const boilerplateRatio = matchedPhrases.length / Math.max(1, stats.sentences);
    const repetitionPenalty = Math.min(28, repeatedNgrams.length * 6 + repeatedWords * 4);
    const diversityPenalty = lexicalDiversity < 0.5 ? Math.round((0.5 - lexicalDiversity) * 45) : 0;
    const phrasePenalty = Math.min(35, Math.round(matchedPhrases.length * 4.5 + boilerplateRatio * 12));
    const repoPenalty = Math.round(topRepoOverlap * 0.75);

    const rawScore = phrasePenalty + repetitionPenalty + diversityPenalty + repoPenalty;
    const similarityScore = Math.max(3, Math.min(92, rawScore));
    const originalityScore = 100 - similarityScore;
    const uniqueContentPct = Math.max(15, Math.min(98, Math.round(lexicalDiversity * 100 * 0.65 + originalityScore * 0.35)));
    const avgSentenceLen = stats.sentences ? Math.round(stats.words / stats.sentences) : stats.words;
    const riskLevel = similarityScore <= 25 ? 'Low' : similarityScore <= 50 ? 'Medium' : 'High';

    const suspiciousPatterns = [];
    if (repoMatches.length > 0) {
      suspiciousPatterns.push('Phrase overlap detected against ' + repoMatches.length + ' existing department submission(s).');
    }
    if (matchedPhrases.length >= 3) {
      suspiciousPatterns.push('Frequent use of standard academic boilerplate phrasing (' + matchedPhrases.length + ' phrases matched).');
    }
    if (repeatedNgrams.length > 0) {
      suspiciousPatterns.push('Repeated 4-word sequences found inside text (' + repeatedNgrams.length + ' repeated phrase(s)).');
    }
    if (lexicalDiversity < 0.45) {
      suspiciousPatterns.push('Low vocabulary diversity (type-token ratio ' + Math.round(lexicalDiversity * 100) + '%), indicating repetitive wording.');
    }
    if (!suspiciousPatterns.length) {
      suspiciousPatterns.push('No notable repository overlap, repetitive structures, or excessive boilerplate detected.');
    }

    const strengths = [];
    if (repoMatches.length === 0) {
      strengths.push('Zero 4-word phrase overlap found against indexed department theses.');
    }
    if (lexicalDiversity >= 0.55) {
      strengths.push('Strong vocabulary variety across the analyzed text.');
    }
    if (avgSentenceLen >= 12 && avgSentenceLen <= 26) {
      strengths.push('Well-balanced average sentence length (' + avgSentenceLen + ' words per sentence).');
    }
    if (matchedPhrases.length <= 2) {
      strengths.push('Minimal reliance on generic academic template expressions.');
    }
    if (!strengths.length) {
      strengths.push('Readable sentence structure.');
    }

    const suggestions = [];
    if (repoMatches.length > 0) {
      suggestions.push('Review shared wording with "' + repoMatches[0].title + '" (' + repoMatches[0].overlapPct + '% overlap) and cite or paraphrase.');
    }
    if (matchedPhrases.length > 0) {
      suggestions.push('Replace generic phrases (' + matchedPhrases.slice(0, 3).join(', ') + ') with specifics from your methodology.');
    }
    if (repeatedNgrams.length > 0) {
      suggestions.push('Vary repeated expressions such as "' + repeatedNgrams[0] + '".');
    }
    if (stats.words < 50) {
      suggestions.push('Paste a longer section or upload the full thesis PDF for a more representative originality score.');
    }
    suggestions.push('Ensure all cited literature and standard definitions include proper references before Turnitin submission.');

    const verdict = similarityScore <= 25
      ? 'High Originality'
      : similarityScore <= 50
        ? 'Moderate Overlap - Minor Edits Advised'
        : 'Elevated Similarity - Revision Recommended';

    const verdictDesc = similarityScore <= 25
      ? 'The analyzed text shows healthy vocabulary diversity and minimal phrase overlap.'
      : similarityScore <= 50
        ? 'The text is mostly original but contains repeated wording, common phrases, or partial repository overlap.'
        : 'Significant overlap or repetitive phrasing detected. Review highlighted text before submission.';

    const repoSnippets = [];
    repoMatches.forEach(function (m) {
      m.snippets.forEach(function (s) { repoSnippets.push(s); });
    });

    return {
      mode: 'PDF & Repository Engine',
      plagiarism_score: similarityScore,
      originality_score: originalityScore,
      unique_content_pct: uniqueContentPct,
      risk_level: riskLevel,
      avg_sentence_length: avgSentenceLen,
      verdict: verdict,
      verdict_description: verdictDesc,
      repo_matches: repoMatches,
      high_highlights: Array.from(new Set(repoSnippets.concat(repeatedNgrams))).slice(0, 12),
      warn_highlights: matchedPhrases.slice(0, 12),
      flagged_phrases: Array.from(new Set(repoSnippets.concat(matchedPhrases, repeatedNgrams))).slice(0, 8),
      suspicious_patterns: suspiciousPatterns,
      strengths: strengths,
      suggestions: suggestions,
      writing_style_notes: 'Lexical diversity is ' + Math.round(lexicalDiversity * 100) + '% with an average of ' + avgSentenceLen + ' words per sentence across ' + stats.sentences + ' sentence(s).',
      overall_assessment: 'Screened ' + stats.words + ' words' + (activePageCount ? ' across ' + activePageCount + ' PDF page(s)' : '') + '. Estimated similarity is ' + similarityScore + '% with an originality index of ' + originalityScore + '%.'
    };
  }

  function buildHighlightedHtml(rawText, highPhrases, warnPhrases) {
    const excerpt = rawText.slice(0, 6000);
    const phrases = [];
    (highPhrases || []).forEach(function (p) {
      if (p && p.length >= 4) phrases.push({ phrase: p, cls: 'mark-high' });
    });
    (warnPhrases || []).forEach(function (p) {
      if (p && p.length >= 4) phrases.push({ phrase: p, cls: 'mark-warn' });
    });

    if (!phrases.length) {
      return window.TVUtils.escapeHtml(excerpt);
    }

    // Sort longest first so longer multi-word phrases match before shorter ones
    phrases.sort(function (a, b) { return b.phrase.length - a.phrase.length; });

    const escapedMap = phrases.map(function (item) {
      const pattern = item.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      return { regex: new RegExp(pattern, 'gi'), cls: item.cls };
    });

    // Tokenize non-overlapping matches using placeholders on escaped output
    let working = excerpt;
    const markers = [];
    escapedMap.forEach(function (entry) {
      working = working.replace(entry.regex, function (matched) {
        const token = '@@TVMARK_' + markers.length + '@@';
        markers.push('<mark class="' + entry.cls + '">' + window.TVUtils.escapeHtml(matched) + '</mark>');
        return token;
      });
    });

    let safeHtml = window.TVUtils.escapeHtml(working);
    markers.forEach(function (markup, idx) {
      safeHtml = safeHtml.replace('@@TVMARK_' + idx + '@@', markup);
    });

    if (rawText.length > 6000) {
      safeHtml += '\n\n[Preview truncated to first 6,000 characters]';
    }
    return safeHtml;
  }

  async function analyzeWithOptionalApi(text) {
    const endpoint = (sessionStorage.getItem('tv_claude_endpoint') || '').trim();
    const apiKey = (sessionStorage.getItem('tv_claude_key') || '').trim();
    if (!endpoint) return null;

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['x-api-key'] = apiKey;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 900,
        messages: [{
          role: 'user',
          content:
            'Analyze this thesis text for academic originality and return ONLY raw JSON with keys: ' +
            'plagiarism_score (0-100), originality_score (0-100), unique_content_pct (0-100), ' +
            'risk_level (Low|Medium|High), verdict, verdict_description, flagged_phrases (array), ' +
            'suspicious_patterns (array), strengths (array), suggestions (array), writing_style_notes, overall_assessment.\n\n' +
            text.slice(0, 3000)
        }]
      })
    });

    if (!response.ok) return null;
    const data = await response.json();
    const rawText = (data.content || []).map(function (c) { return c.text || ''; }).join('');
    const parsed = JSON.parse(rawText.replace(/```json|```/g, '').trim());
    const stats = countTextStats(text);
    parsed.mode = 'Claude API';
    parsed.avg_sentence_length = stats.sentences ? Math.round(stats.words / stats.sentences) : stats.words;
    return parsed;
  }

  function renderReport(result, stats, rawText) {
    const card = document.getElementById('plag-results-card');
    if (!card) return;

    const score = Math.round(result.plagiarism_score || 0);
    const orig = Math.round(result.originality_score || (100 - score));
    const unique = Math.round(result.unique_content_pct || orig);

    let ringColor = '#0f766e';
    if (score > 25) ringColor = '#d97706';
    if (score > 50) ringColor = '#dc2626';

    const ring = document.getElementById('score-ring');
    if (ring) {
      ring.style.setProperty('--ring-color', ringColor);
      ring.style.setProperty('--ring-deg', Math.round((score / 100) * 360) + 'deg');
    }

    const subtitleEl = document.getElementById('analysis-source-subtitle');
    if (subtitleEl) {
      subtitleEl.textContent = activeSourceLabel
        ? 'Source: ' + activeSourceLabel + (activePageCount ? ' (' + activePageCount + ' pages)' : '')
        : 'Direct text analysis';
    }

    document.getElementById('analysis-mode-badge').textContent = result.mode || 'PDF & Repository Engine';
    const scoreValEl = document.getElementById('score-ring-value');
    scoreValEl.textContent = score + '%';
    scoreValEl.style.color = ringColor;

    document.getElementById('verdict-heading').textContent = result.verdict || 'Analysis Complete';
    document.getElementById('verdict-summary').textContent = result.verdict_description || '';

    document.getElementById('orig-score-text').textContent = orig + '%';
    document.getElementById('orig-progress-bar').style.width = orig + '%';
    document.getElementById('unique-score-text').textContent = unique + '%';
    document.getElementById('unique-progress-bar').style.width = unique + '%';

    document.getElementById('metric-words').textContent = stats.words.toLocaleString();
    document.getElementById('metric-sentences').textContent = stats.sentences;
    document.getElementById('metric-avg-len').textContent = result.avg_sentence_length || 0;

    const riskEl = document.getElementById('metric-risk');
    riskEl.textContent = result.risk_level || 'Low';
    riskEl.style.color = ringColor;

    const esc = window.TVUtils.escapeHtml;
    function renderListBlock(title, items) {
      if (!items || !items.length) return '';
      return (
        '<div class="analysis-block">' +
          '<h4>' + esc(title) + '</h4>' +
          '<ul class="analysis-list">' +
            items.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') +
          '</ul>' +
        '</div>'
      );
    }

    let repoHtml = '';
    if (result.repo_matches && result.repo_matches.length) {
      repoHtml =
        '<div class="analysis-block">' +
          '<h4>Matched Department Submissions</h4>' +
          result.repo_matches.map(function (m) {
            return (
              '<div class="source-match-row">' +
                '<div style="min-width: 0;">' +
                  '<div style="font-weight: 600; font-size: 0.88rem;">' + esc(m.title) + '</div>' +
                  '<div style="font-size: 0.78rem; color: var(--text-muted);">' +
                    esc(m.author) + (m.year ? ' &middot; ' + esc(m.year) : '') +
                    ' &middot; ' + m.sharedCount + ' shared 4-word phrase(s)' +
                  '</div>' +
                '</div>' +
                '<span class="badge badge-' + (m.overlapPct >= 30 ? 'rejected' : 'review') + '">' + m.overlapPct + '% overlap</span>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    } else {
      repoHtml =
        '<div class="analysis-block">' +
          '<h4>Matched Department Submissions</h4>' +
          '<p style="font-size: 0.86rem; color: var(--text-secondary);">No matching 4-word sequences found in other ThesisVault records.</p>' +
        '</div>';
    }

    const highlightHtml =
      '<div class="analysis-block">' +
        '<h4>Highlighted Document Preview</h4>' +
        '<div class="highlight-preview">' +
          buildHighlightedHtml(rawText, result.high_highlights || result.flagged_phrases, result.warn_highlights || []) +
        '</div>' +
      '</div>';

    const detailsEl = document.getElementById('analysis-details');
    if (detailsEl) {
      detailsEl.innerHTML =
        '<div class="analysis-block"><h4>Overall Assessment</h4><p style="font-size: 0.88rem; color: var(--text-secondary);">' + esc(result.overall_assessment || '') + '</p></div>' +
        repoHtml +
        highlightHtml +
        renderListBlock('Flagged Phrases & Repetitions', result.flagged_phrases) +
        renderListBlock('Detected Patterns', result.suspicious_patterns) +
        renderListBlock('Strengths', result.strengths) +
        renderListBlock('Suggestions for Improvement', result.suggestions) +
        (result.writing_style_notes
          ? '<div class="analysis-block"><h4>Style Notes</h4><p style="font-size: 0.88rem; color: var(--text-secondary);">' + esc(result.writing_style_notes) + '</p></div>'
          : '');
    }

    card.classList.remove('hidden');
  }

  async function runAnalysis() {
    const textarea = document.getElementById('plag-textarea');
    const text = (textarea?.value || '').trim();
    if (text.length < 20) {
      window.TVUtils.showToast('Please enter at least 20 characters or upload a PDF document.', 'error');
      return;
    }

    const btn = document.getElementById('analyze-btn');
    btn.disabled = true;
    btn.textContent = 'Analyzing...';

    const stats = countTextStats(text);
    let result = null;

    try {
      result = await analyzeWithOptionalApi(text);
    } catch (e) {
      result = null;
    }

    if (!result) {
      result = analyzeTextLocally(text);
    }

    renderReport(result, stats, text);

    const history = readHistory();
    history.unshift({
      date: window.TVUtils.formatDate(new Date().toISOString()),
      score: Math.round(result.plagiarism_score || 0),
      risk: result.risk_level || 'Low',
      words: stats.words,
      source: activeSourceLabel || '',
      preview: (activeSourceLabel ? activeSourceLabel + ' - ' : '') + text.slice(0, 90) + (text.length > 90 ? '...' : ''),
      fullText: text.slice(0, 12000)
    });
    writeHistory(history);
    renderHistory();

    btn.disabled = false;
    btn.textContent = 'Analyze Document';
    window.TVUtils.showToast('Originality analysis complete.', 'success');
  }

  async function handleLocalFileSelect(file) {
    if (!file) return;
    const textarea = document.getElementById('plag-textarea');
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isTxt = file.type === 'text/plain' || /\.txt$/i.test(file.name);

    if (!isPdf && !isTxt) {
      setExtractStatus('Unsupported file format. Please choose a .pdf or .txt file.', true);
      window.TVUtils.showToast('Only PDF or TXT files are supported.', 'error');
      return;
    }

    activeThesisId = null;
    activeSourceLabel = file.name;

    if (isTxt) {
      const content = await file.text();
      activePageCount = 0;
      if (textarea) textarea.value = content;
      updateCounter();
      setExtractStatus('Loaded text from ' + file.name + '.', false);
      window.TVUtils.showToast('Text loaded from file.', 'success');
      return;
    }

    try {
      setExtractStatus('Reading PDF pages from ' + file.name + '...', false);
      const buffer = await file.arrayBuffer();
      const extracted = await extractTextFromPdfBuffer(buffer, function (page, totalRead) {
        setExtractStatus('Extracting text from page ' + page + ' of ' + totalRead + '...', false);
      });

      if (!extracted.text) {
        activePageCount = extracted.totalPages;
        setExtractStatus('No selectable text found in ' + file.name + ' (the PDF may contain scanned images).', true);
        window.TVUtils.showToast('PDF appears to be image-only or empty.', 'error');
        return;
      }

      activePageCount = extracted.pagesRead;
      if (textarea) textarea.value = extracted.text;
      updateCounter();
      setExtractStatus(
        'Extracted text from ' + extracted.pagesRead + ' of ' + extracted.totalPages + ' page(s) in ' + file.name + '.',
        false
      );
      window.TVUtils.showToast('PDF text extracted successfully.', 'success');
    } catch (err) {
      setExtractStatus('Failed to read PDF: ' + (err.message || 'Unknown error'), true);
      window.TVUtils.showToast('Could not extract text from PDF.', 'error');
    }
  }

  async function loadThesisAndScan(thesis, autoRun) {
    if (!thesis) return;
    const textarea = document.getElementById('plag-textarea');
    activeThesisId = thesis.id;
    activeSourceLabel = thesis.title;
    activePageCount = 0;
    switchTab('check');

    let loadedFromPdf = false;
    if (thesis.file_path) {
      try {
        setExtractStatus('Downloading and extracting PDF for "' + thesis.title + '"...', false);
        const { data: urlData, error: urlErr } = await window.sb.storage
          .from('theses')
          .createSignedUrl(thesis.file_path, 3600);

        if (!urlErr && urlData?.signedUrl) {
          const resp = await fetch(urlData.signedUrl);
          if (resp.ok) {
            const buffer = await resp.arrayBuffer();
            const extracted = await extractTextFromPdfBuffer(buffer, function (page, totalRead) {
              setExtractStatus('Extracting PDF page ' + page + ' of ' + totalRead + '...', false);
            });

            if (extracted.text) {
              activePageCount = extracted.pagesRead;
              if (textarea) textarea.value = extracted.text;
              updateCounter();
              setExtractStatus(
                'Extracted ' + extracted.pagesRead + ' page(s) from thesis PDF: ' + thesis.title,
                false
              );
              loadedFromPdf = true;
            }
          }
        }
      } catch (e) {
        loadedFromPdf = false;
      }
    }

    if (!loadedFromPdf) {
      const fallbackText = [thesis.title, thesis.abstract].filter(Boolean).join('\n\n');
      if (fallbackText.trim().length < 20) {
        setExtractStatus('No readable PDF text or abstract available for "' + thesis.title + '".', true);
        window.TVUtils.showToast('Thesis has no extractable PDF text or abstract.', 'error');
        return;
      }
      if (textarea) textarea.value = fallbackText;
      updateCounter();
      setExtractStatus(
        thesis.file_path
          ? 'PDF had no selectable text; loaded title and abstract for screening.'
          : 'No PDF attached; loaded title and abstract for screening.',
        false
      );
    }

    if (autoRun) {
      await runAnalysis();
    } else {
      window.TVUtils.showToast('Thesis text loaded into analyzer.', 'success');
    }
  }

  function renderThesesList() {
    const container = document.getElementById('my-theses-select-list');
    if (!container) return;

    if (!accessibleTheses.length) {
      container.innerHTML = '<div class="empty-state">No theses found for your account.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    container.innerHTML = accessibleTheses.map(function (t) {
      const ownerName = t.owner?.name ? 'Student: ' + t.owner.name + ' &middot; ' : '';
      const pdfBadge = t.file_path
        ? '<span class="badge badge-approved">PDF Attached</span>'
        : '<span class="badge badge-draft">Abstract Only</span>';

      return (
        '<div class="version-item">' +
          '<div style="min-width: 0; flex: 1;">' +
            '<div style="font-weight: 600; font-size: 0.92rem;">' + esc(t.title) + '</div>' +
            '<div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem;">' +
              ownerName + esc(t.program) + ' &middot; ' + esc(t.year) + ' &middot; ' + esc(window.TVUtils.statusLabel(t.status)) +
            '</div>' +
          '</div>' +
          '<div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">' +
            pdfBadge +
            '<button type="button" class="btn btn-primary btn-sm" data-action="scan-thesis" data-id="' + esc(t.id) + '">' +
              (t.file_path ? 'Scan PDF' : 'Scan Abstract') +
            '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderHistory() {
    const container = document.getElementById('history-list');
    if (!container) return;

    const history = readHistory();
    if (!history.length) {
      container.innerHTML = '<div class="empty-state">No checks recorded yet.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    container.innerHTML = history.map(function (item, idx) {
      const badgeClass = item.score <= 25 ? 'approved' : item.score <= 50 ? 'review' : 'rejected';
      return (
        '<div class="version-item">' +
          '<div style="min-width: 0; flex: 1;">' +
            '<div style="font-size: 0.88rem; color: var(--text-primary);">' + esc(item.preview) + '</div>' +
            '<div style="font-size: 0.78rem; color: var(--text-muted);">' + esc(item.date) + ' &middot; ' + esc(item.words) + ' words</div>' +
          '</div>' +
          '<div style="display: flex; align-items: center; gap: 0.5rem;">' +
            '<span class="badge badge-' + badgeClass + '">' + esc(item.score) + '% Similarity</span>' +
            (item.fullText ? '<button type="button" class="btn btn-secondary btn-sm" data-action="load-history" data-idx="' + idx + '">Re-open</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'tab-' + tabName);
    });
  }

  function bindEvents() {
    const textarea = document.getElementById('plag-textarea');
    const fileInput = document.getElementById('plag-pdf-input');

    if (textarea) {
      textarea.addEventListener('input', function () {
        activePageCount = 0;
        updateCounter();
      });
    }

    document.getElementById('choose-pdf-btn')?.addEventListener('click', function () {
      fileInput?.click();
    });

    fileInput?.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      if (file) handleLocalFileSelect(file);
      fileInput.value = '';
    });

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
    });

    document.getElementById('analyze-btn')?.addEventListener('click', runAnalysis);
    document.getElementById('print-plag-report-btn')?.addEventListener('click', function () {
      window.print();
    });

    document.getElementById('clear-text-btn')?.addEventListener('click', function () {
      if (textarea) textarea.value = '';
      activeThesisId = null;
      activeSourceLabel = '';
      activePageCount = 0;
      updateCounter();
      setExtractStatus('Extracts text directly from PDF pages in your browser (supports up to 60 pages).', false);
      document.getElementById('plag-results-card')?.classList.add('hidden');
    });

    document.getElementById('load-sample-btn')?.addEventListener('click', function () {
      if (!textarea) return;
      activeThesisId = null;
      activeSourceLabel = 'Sample Thesis Excerpt';
      activePageCount = 0;
      textarea.value =
        'Universities generate hundreds of undergraduate and graduate dissertations each academic year, ' +
        'yet many departments still coordinate submissions through ad-hoc email threads and shared folders. ' +
        'ThesisVault centralizes thesis metadata, versioned PDF uploads, supervisor feedback, and archival ' +
        'publishing inside a single role-restricted web portal built over PostgreSQL row-level security. ' +
        'By binding each workflow transition to explicit review records, students receive transparent revision ' +
        'notes while administrators maintain an auditable public catalog of approved scholarship.';
      updateCounter();
    });

    document.getElementById('clear-history-btn')?.addEventListener('click', function () {
      localStorage.removeItem(getHistoryKey());
      renderHistory();
      window.TVUtils.showToast('Check history cleared.');
    });

    const settingsCard = document.getElementById('api-settings-card');
    document.getElementById('toggle-api-settings-btn')?.addEventListener('click', function () {
      settingsCard?.classList.toggle('hidden');
    });
    document.getElementById('save-api-settings-btn')?.addEventListener('click', function () {
      const endpoint = document.getElementById('api-endpoint-input').value.trim();
      const key = document.getElementById('api-key-input').value.trim();
      if (endpoint) sessionStorage.setItem('tv_claude_endpoint', endpoint);
      else sessionStorage.removeItem('tv_claude_endpoint');
      if (key) sessionStorage.setItem('tv_claude_key', key);
      else sessionStorage.removeItem('tv_claude_key');
      settingsCard?.classList.add('hidden');
      window.TVUtils.showToast('API settings updated for this session.', 'success');
    });
    document.getElementById('clear-api-settings-btn')?.addEventListener('click', function () {
      sessionStorage.removeItem('tv_claude_endpoint');
      sessionStorage.removeItem('tv_claude_key');
      document.getElementById('api-endpoint-input').value = '';
      document.getElementById('api-key-input').value = '';
      window.TVUtils.showToast('API settings cleared.');
    });

    document.querySelector('.main-content')?.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;

      if (btn.dataset.action === 'scan-thesis') {
        const thesis = accessibleTheses.find(function (t) { return t.id === btn.dataset.id; });
        loadThesisAndScan(thesis, true);
      } else if (btn.dataset.action === 'load-history') {
        const idx = parseInt(btn.dataset.idx, 10);
        const item = readHistory()[idx];
        if (item?.fullText) {
          activeThesisId = null;
          activeSourceLabel = item.source || 'Previous Check';
          activePageCount = 0;
          textarea.value = item.fullText;
          updateCounter();
          switchTab('check');
        }
      }
    });
  }

  async function loadRoleThesesAndPool() {
    const tabBtn = document.getElementById('tab-theses-btn');
    const tabHeading = document.getElementById('theses-tab-heading');

    let query = window.sb
      .from('theses')
      .select('id, title, program, year, status, abstract, keywords, file_path, owner_id, supervisor_id, owner:profiles!theses_owner_id_fkey(name, roll_number)')
      .order('created_at', { ascending: false });

    if (currentRole === 'student') {
      if (tabBtn) tabBtn.textContent = 'Check My Thesis';
      if (tabHeading) tabHeading.textContent = 'Your Uploaded Theses';
      query = query.eq('owner_id', currentUser.id);
    } else if (currentRole === 'supervisor') {
      if (tabBtn) tabBtn.textContent = 'Assigned Theses';
      if (tabHeading) tabHeading.textContent = 'Assigned Student Theses';
      query = query.eq('supervisor_id', currentUser.id);
    } else {
      if (tabBtn) tabBtn.textContent = 'Department Theses';
      if (tabHeading) tabHeading.textContent = 'Department Theses';
    }

    const [ownRes, poolRes] = await Promise.all([
      query,
      window.sb
        .from('theses')
        .select('id, title, abstract, keywords, year, owner:profiles!theses_owner_id_fkey(name)')
        .limit(200)
    ]);

    accessibleTheses = ownRes.data || [];
    comparisonPool = poolRes.data || [];
    renderThesesList();
  }

  async function initPlagiarismPage() {
    window.TVUtils.initSidebarDrawer();
    const auth = await window.TVAuth.requireAuth(['student', 'supervisor', 'admin', 'evaluator']);
    if (!auth) return;

    currentUser = auth.user;
    currentRole = auth.role;

    const backLink = document.getElementById('back-dashboard-link');
    if (backLink) backLink.href = window.TVAuth.getDashboardUrl(auth.role);

    document.getElementById('api-endpoint-input').value = sessionStorage.getItem('tv_claude_endpoint') || '';
    document.getElementById('api-key-input').value = sessionStorage.getItem('tv_claude_key') || '';

    bindEvents();
    updateCounter();
    renderHistory();
    await loadRoleThesesAndPool();

    // Support direct deep-linking from Supervisor/Student dashboards
    const params = new URLSearchParams(window.location.search);
    const targetThesisId = params.get('thesisId');
    const autoRun = params.get('auto') === '1';

    if (targetThesisId) {
      let target = accessibleTheses.find(function (t) { return t.id === targetThesisId; });
      if (!target) {
        const { data } = await window.sb
          .from('theses')
          .select('id, title, program, year, status, abstract, keywords, file_path, owner:profiles!theses_owner_id_fkey(name, roll_number)')
          .eq('id', targetThesisId)
          .single();
        target = data || null;
      }
      if (target) {
        await loadThesisAndScan(target, autoRun);
      }
    }
  }

  document.addEventListener('DOMContentLoaded', initPlagiarismPage);
})();
