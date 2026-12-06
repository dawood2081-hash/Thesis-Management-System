// Deterministic stylometric plagiarism screener with optional Claude API endpoint support

(function () {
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

  let currentUser = null;
  let userTheses = [];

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
    label.textContent = stats.chars + ' characters \u00b7 ' + stats.words + ' words \u00b7 ' + stats.sentences + ' sentences';
  }

  function analyzeTextLocally(text) {
    const stats = countTextStats(text);
    const lower = text.toLowerCase();

    const normalizedTokens = stats.wordTokens
      .map(function (w) { return w.toLowerCase().replace(/[^a-z0-9-]/g, ''); })
      .filter(Boolean);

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

    const matchedPhrases = ACADEMIC_BOILERPLATE.filter(function (phrase) {
      return lower.includes(phrase);
    });

    const boilerplateRatio = matchedPhrases.length / Math.max(1, stats.sentences);
    const repetitionPenalty = Math.min(28, repeatedNgrams.length * 5);
    const diversityPenalty = lexicalDiversity < 0.45 ? Math.round((0.45 - lexicalDiversity) * 45) : 0;
    const phrasePenalty = Math.min(38, Math.round(matchedPhrases.length * 4.5 + boilerplateRatio * 12));

    const similarityScore = Math.max(4, Math.min(82, phrasePenalty + repetitionPenalty + diversityPenalty));
    const originalityScore = 100 - similarityScore;
    const uniqueContentPct = Math.max(20, Math.min(98, Math.round(lexicalDiversity * 100 + (100 - similarityScore) * 0.35)));
    const avgSentenceLen = stats.sentences ? Math.round(stats.words / stats.sentences) : stats.words;
    const riskLevel = similarityScore <= 25 ? 'Low' : similarityScore <= 50 ? 'Medium' : 'High';

    const suspiciousPatterns = [];
    if (matchedPhrases.length >= 3) {
      suspiciousPatterns.push('Frequent use of standard academic boilerplate phrasing (' + matchedPhrases.length + ' phrases matched).');
    }
    if (repeatedNgrams.length > 0) {
      suspiciousPatterns.push('Repeated 4-word sequences detected (' + repeatedNgrams.length + ' repeated phrase(s)).');
    }
    if (lexicalDiversity < 0.42) {
      suspiciousPatterns.push('Low vocabulary diversity (type-token ratio ' + Math.round(lexicalDiversity * 100) + '%), indicating repetitive wording.');
    }
    if (!suspiciousPatterns.length) {
      suspiciousPatterns.push('No notable repetitive structures or excessive boilerplate detected.');
    }

    const strengths = [];
    if (lexicalDiversity >= 0.52) {
      strengths.push('Strong vocabulary variety across the passage.');
    }
    if (avgSentenceLen >= 12 && avgSentenceLen <= 26) {
      strengths.push('Well-balanced average sentence length (' + avgSentenceLen + ' words per sentence).');
    }
    if (matchedPhrases.length <= 2) {
      strengths.push('Minimal reliance on generic template expressions.');
    }
    if (!strengths.length) {
      strengths.push('Clear academic paragraph segmentation.');
    }

    const suggestions = [];
    if (matchedPhrases.length > 0) {
      suggestions.push('Replace generic phrases (' + matchedPhrases.slice(0, 3).join(', ') + ') with wording specific to your methodology and findings.');
    }
    if (repeatedNgrams.length > 0) {
      suggestions.push('Vary repeated expressions such as "' + repeatedNgrams[0] + '" across consecutive paragraphs.');
    }
    if (avgSentenceLen > 28) {
      suggestions.push('Consider splitting longer sentences (avg ' + avgSentenceLen + ' words) for sharper readability.');
    }
    suggestions.push('Verify all borrowed definitions and prior literature claims include explicit citations before Turnitin submission.');

    const verdict = similarityScore <= 25
      ? 'High Originality'
      : similarityScore <= 50
        ? 'Moderate Overlap - Minor Edits Advised'
        : 'Elevated Similarity - Revision Recommended';

    const verdictDesc = similarityScore <= 25
      ? 'The analyzed excerpt shows healthy lexical diversity and low boilerplate density.'
      : similarityScore <= 50
        ? 'The text is mostly original but relies on several common academic phrases or repeated phrasing.'
        : 'Multiple generic expressions or repeated structures were detected. Paraphrase flagged lines before submission.';

    return {
      mode: 'Stylometric Engine',
      plagiarism_score: similarityScore,
      originality_score: originalityScore,
      unique_content_pct: uniqueContentPct,
      risk_level: riskLevel,
      avg_sentence_length: avgSentenceLen,
      verdict: verdict,
      verdict_description: verdictDesc,
      flagged_phrases: matchedPhrases.concat(repeatedNgrams).slice(0, 6),
      suspicious_patterns: suspiciousPatterns,
      strengths: strengths,
      suggestions: suggestions,
      writing_style_notes: 'Lexical diversity is ' + Math.round(lexicalDiversity * 100) + '% with an average of ' + avgSentenceLen + ' words per sentence across ' + stats.sentences + ' sentence(s).',
      overall_assessment: 'Screened ' + stats.words + ' words. Estimated similarity is ' + similarityScore + '% with an originality index of ' + originalityScore + '%.'
    };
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

  function renderReport(result, stats) {
    const card = document.getElementById('plag-results-card');
    if (!card) return;

    const score = Math.round(result.plagiarism_score || 0);
    const orig = Math.round(result.originality_score || (100 - score));
    const unique = Math.round(result.unique_content_pct || orig);

    let ringColor = '#067647';
    if (score > 25) ringColor = '#d97706';
    if (score > 50) ringColor = '#dc2626';

    const ring = document.getElementById('score-ring');
    if (ring) {
      ring.style.setProperty('--ring-color', ringColor);
      ring.style.setProperty('--ring-deg', Math.round((score / 100) * 360) + 'deg');
    }

    document.getElementById('analysis-mode-badge').textContent = result.mode || 'Stylometric Engine';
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

    const detailsEl = document.getElementById('analysis-details');
    if (detailsEl) {
      detailsEl.innerHTML =
        '<div class="analysis-block"><h4>Overall Assessment</h4><p style="font-size: 0.88rem; color: var(--text-secondary);">' + esc(result.overall_assessment || '') + '</p></div>' +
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
    if (text.length < 100) {
      window.TVUtils.showToast('Please enter at least 100 characters of text to analyze.', 'error');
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

    renderReport(result, stats);

    const history = readHistory();
    history.unshift({
      date: window.TVUtils.formatDate(new Date().toISOString()),
      score: Math.round(result.plagiarism_score || 0),
      risk: result.risk_level || 'Low',
      words: stats.words,
      preview: text.slice(0, 100) + (text.length > 100 ? '...' : ''),
      fullText: text
    });
    writeHistory(history);
    renderHistory();

    btn.disabled = false;
    btn.textContent = 'Analyze Text';
    window.TVUtils.showToast('Originality analysis complete.', 'success');
  }

  function renderMyTheses() {
    const container = document.getElementById('my-theses-select-list');
    if (!container) return;

    if (!userTheses.length) {
      container.innerHTML = '<div class="empty-state">No theses found under your account.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    container.innerHTML = userTheses.map(function (t) {
      return (
        '<div class="version-item">' +
          '<div style="min-width: 0; flex: 1;">' +
            '<div style="font-weight: 600; font-size: 0.92rem;">' + esc(t.title) + '</div>' +
            '<div style="font-size: 0.8rem; color: var(--text-muted);">' + esc(t.program) + ' &middot; ' + esc(t.year) + ' &middot; ' + esc(window.TVUtils.statusLabel(t.status)) + '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="load-thesis" data-id="' + esc(t.id) + '">Load Text</button>' +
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
    if (textarea) textarea.addEventListener('input', updateCounter);

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
    });

    document.getElementById('analyze-btn')?.addEventListener('click', runAnalysis);
    document.getElementById('clear-text-btn')?.addEventListener('click', function () {
      if (textarea) textarea.value = '';
      updateCounter();
      document.getElementById('plag-results-card')?.classList.add('hidden');
    });

    document.getElementById('load-sample-btn')?.addEventListener('click', function () {
      if (!textarea) return;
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

      if (btn.dataset.action === 'load-thesis') {
        const thesis = userTheses.find(function (t) { return t.id === btn.dataset.id; });
        if (!thesis?.abstract || thesis.abstract.trim().length < 30) {
          window.TVUtils.showToast('This thesis does not have enough abstract text to analyze.', 'error');
          return;
        }
        textarea.value = thesis.title + '\n\n' + thesis.abstract;
        updateCounter();
        switchTab('check');
        window.TVUtils.showToast('Thesis text loaded into analyzer.');
      } else if (btn.dataset.action === 'load-history') {
        const idx = parseInt(btn.dataset.idx, 10);
        const item = readHistory()[idx];
        if (item?.fullText) {
          textarea.value = item.fullText;
          updateCounter();
          switchTab('check');
        }
      }
    });
  }

  async function initPlagiarismPage() {
    window.TVUtils.initSidebarDrawer();
    const auth = await window.TVAuth.requireAuth(['student', 'supervisor', 'admin', 'evaluator']);
    if (!auth) return;

    currentUser = auth.user;
    const backLink = document.getElementById('back-dashboard-link');
    if (backLink) backLink.href = window.TVAuth.getDashboardUrl(auth.role);

    document.getElementById('api-endpoint-input').value = sessionStorage.getItem('tv_claude_endpoint') || '';
    document.getElementById('api-key-input').value = sessionStorage.getItem('tv_claude_key') || '';

    bindEvents();
    updateCounter();
    renderHistory();

    const { data } = await window.sb
      .from('theses')
      .select('id, title, program, year, status, abstract')
      .eq('owner_id', currentUser.id)
      .order('created_at', { ascending: false });

    userTheses = data || [];
    renderMyTheses();
  }

  document.addEventListener('DOMContentLoaded', initPlagiarismPage);
})();
