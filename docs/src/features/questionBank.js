// 题库管理模块 - 题库的增删改查和答题状态追踪

import { safeLocalStorageGet, safeLocalStorageSet, safeJsonParse } from '../core/storage.js';
import { escapeHtml } from '../utils/dom.js';

const STORAGE_KEY = 'questionBanks';
let banks = [];

export function loadQuestionBanks() {
    const raw = safeLocalStorageGet(STORAGE_KEY);
    const parsed = raw ? safeJsonParse(raw, []) : [];
    banks = Array.isArray(parsed) ? parsed.filter(bank =>
        bank && typeof bank === 'object'
        && (typeof bank.id === 'number' || typeof bank.id === 'string')
        && typeof bank.name === 'string'
        && Array.isArray(bank.questions)
    ) : [];
    for (const bank of banks) {
        const oldQuestions = bank.questions;
        const oldResults = bank.results && typeof bank.results === 'object' && !Array.isArray(bank.results)
            ? bank.results
            : {};
        const indexMap = new Map();
        const questions = [];
        oldQuestions.forEach((question, oldIndex) => {
            const valid = question && typeof question.question === 'string'
                && Array.isArray(question.options)
                && question.options.length >= 2
                && question.options.every(option => option && typeof option.letter === 'string' && typeof option.text === 'string')
                && typeof question.answer === 'string';
            if (valid) {
                indexMap.set(oldIndex, questions.length);
                questions.push(question);
            }
        });
        bank.questions = questions;
        bank.results = Object.fromEntries(Object.entries(oldResults).flatMap(([oldIndex, result]) => {
            const newIndex = indexMap.get(Number(oldIndex));
            if (newIndex === undefined || !result || !['correct', 'wrong'].includes(result.status)) return [];
            return [[newIndex, result]];
        }));
    }
    return banks;
}

function saveBanks() {
    return safeLocalStorageSet(STORAGE_KEY, JSON.stringify(banks));
}

export function getQuestionBanks() { return banks; }

function createBankId() {
    let id = Date.now();
    const usedIds = new Set(banks.map(bank => bank.id));
    while (usedIds.has(id)) id++;
    return id;
}

// 检查题库名称是否已存在
export function bankNameExists(name) {
    return banks.some(b => b.name === name);
}

export function addQuestionBank(name, questions) {
    const sourceQuestions = Array.isArray(questions) ? questions : [];
    const finalName = name || ('题库 ' + (banks.length + 1));
    const mappedQuestions = sourceQuestions.map((question, sourceIndex) => ({
        sourceIndex,
        question: question && typeof question.question === 'string' && Array.isArray(question.options)
            ? {
                question: question.question,
                options: question.options
                    .filter(option => option && typeof option.letter === 'string')
                    .map(option => ({ letter: option.letter, text: option.text || '' })),
                answer: question.answer,
                explanation: question.explanation || ''
            }
            : null
    })).filter(item => item.question?.options.length > 0);

    if (!mappedQuestions.length) {
        return { bank: null, merged: false, added: 0, total: 0, saved: false, reason: 'empty', questionIndices: [] };
    }

    const existing = banks.find(bank => bank.name === finalName);
    const before = existing ? JSON.stringify(existing) : null;
    const bank = existing || {
        id: createBankId(),
        name: finalName,
        questions: [],
        createdAt: Date.now(),
        results: {}
    };
    const indexes = new Map(bank.questions.map((question, index) => [question.question, index]));
    const questionIndices = [];
    let added = 0;

    for (const item of mappedQuestions) {
        let index = indexes.get(item.question.question);
        if (index === undefined) {
            index = bank.questions.length;
            bank.questions.push(item.question);
            indexes.set(item.question.question, index);
            added++;
        }
        questionIndices[item.sourceIndex] = index;
    }

    if (!existing) banks.unshift(bank);
    const saved = saveBanks();
    if (!saved) {
        if (existing) {
            Object.assign(existing, JSON.parse(before));
        } else {
            banks = banks.filter(item => item !== bank);
        }
    }

    return {
        bank,
        merged: !!existing,
        added,
        total: bank.questions.length,
        saved,
        questionIndices
    };
}

export function deleteQuestionBank(id) {
    const previousBanks = banks;
    banks = banks.filter(bank => bank.id !== id);
    const saved = saveBanks();
    if (!saved) banks = previousBanks;
    return saved;
}

export function clearAllBanks() {
    const previousBanks = banks;
    banks = [];
    const saved = saveBanks();
    if (!saved) banks = previousBanks;
    return saved;
}

export function updateBankResults(bankId, userAnswers, questions) {
    const bank = banks.find(b => b.id === bankId);
    if (!bank || !Array.isArray(userAnswers) || !Array.isArray(questions)) return false;

    const previousResults = { ...bank.results };
    for (let i = 0; i < questions.length; i++) {
        const currentQuestion = questions[i];
        if (!currentQuestion) continue;

        const ua = userAnswers[i];
        if (ua === null || ua === undefined) continue;

        const origIdx = currentQuestion._bankIndex;
        const idx = origIdx !== undefined ? origIdx : i;
        const bankQuestion = bank.questions[idx];
        if (!bankQuestion) continue;

        let normalizedUserAnswer = ua;
        if (Array.isArray(currentQuestion.options) && Array.isArray(bankQuestion.options)) {
            const selectedOption = currentQuestion.options.find(opt => opt && opt.letter === ua);
            if (selectedOption) {
                const originalOption = bankQuestion.options.find(opt => opt && opt.text === selectedOption.text);
                if (originalOption?.letter) {
                    normalizedUserAnswer = originalOption.letter;
                }
            }
        }

        bank.results[idx] = {
            status: ua === currentQuestion.answer ? 'correct' : 'wrong',
            userAnswer: normalizedUserAnswer
        };
    }

    const saved = saveBanks();
    if (!saved) bank.results = previousResults;
    return saved;
}

export function resetBankResults(bankId) {
    const bank = banks.find(b => b.id === bankId);
    if (!bank) return false;
    const previousResults = bank.results;
    bank.results = {};
    const saved = saveBanks();
    if (!saved) bank.results = previousResults;
    return saved;
}

export function getBankStats(bank) {
    const total = bank.questions.length;
    let correct = 0, wrong = 0;
    for (const key of Object.keys(bank.results)) {
        if (bank.results[key].status === 'correct') correct++;
        else wrong++;
    }
    return { total, correct, wrong, pending: total - correct - wrong };
}

// 按答题状态筛选题目（内部共用）
function getQuestionsByStatus(bank, status) {
    const out = [];
    for (const key of Object.keys(bank.results)) {
        if (bank.results[key].status === status) {
            const idx = Number(key);
            if (bank.questions[idx]) out.push({ ...bank.questions[idx], _bankIndex: idx, _userAnswer: bank.results[key].userAnswer });
        }
    }
    return out;
}

export function getCorrectQuestions(bank) {
    return getQuestionsByStatus(bank, 'correct');
}

export function getWrongQuestions(bank) {
    return getQuestionsByStatus(bank, 'wrong');
}

export function getPendingQuestions(bank) {
    const out = [];
    for (let i = 0; i < bank.questions.length; i++) {
        if (!bank.results[i]) out.push({ ...bank.questions[i], _bankIndex: i });
    }
    return out;
}

// 获取题目列表HTML（用于查看详情）
export function renderQuestionDetail(questions, title, bank) {
    if (!questions.length) return '<div class="bank-detail-empty">暂无题目</div>';
    const items = questions.map((q, i) => {
        const idx = q._bankIndex !== undefined ? q._bankIndex : i;
        const result = bank && bank.results[idx];
        const statusClass = result ? (result.status === 'correct' ? 'detail-correct' : 'detail-wrong') : 'detail-pending';
        const statusIcon = result ? (result.status === 'correct' ? '✅' : '❌') : '⏳';
        const opts = q.options.map(opt => {
            let optClass = '';
            if (result) {
                if (opt.letter === q.answer) optClass = 'opt-correct';
                else if (opt.letter === result.userAnswer) optClass = 'opt-wrong';
            }
            return `<div class="bank-detail-opt ${optClass}">${opt.letter}. ${escapeHtml(opt.text)}</div>`;
        }).join('');
        const metaAnswer = result
            ? `<span>正确答案: ${q.answer}</span> <span>| 你的答案: ${result.userAnswer} ${statusIcon}</span>`
            : `<span>正确答案: ${q.answer}</span> <span>${statusIcon} 未作答</span>`;
        const explain = q.explanation ? `<div class="bank-detail-explain">💡 ${escapeHtml(q.explanation)}</div>` : '';
        return `<div class="bank-detail-item ${statusClass}">
            <div class="bank-detail-q"><span class="bank-detail-idx">${i + 1}.</span> ${escapeHtml(q.question)}</div>
            <div class="bank-detail-options">${opts}</div>
            <div class="bank-detail-meta">${metaAnswer}${explain}</div>
        </div>`;
    });
    return `<div class="bank-detail-title">${escapeHtml(title)} (${questions.length}题)</div><div class="bank-detail-list">${items.join('')}</div>`;
}

export function renderBankList(container) {
    if (!container) return;
    if (banks.length === 0) {
        container.innerHTML = `<div class="bank-empty">
            <div style="font-size:36px;margin-bottom:10px">📚</div>
            <div style="color:var(--text-secondary);font-size:14px">暂无题库</div>
            <div style="color:#94a3b8;font-size:12px;margin-top:4px">通过文件导入、文本粘贴或AI出题添加题库</div>
        </div>`;
        return;
    }
    const fragment = document.createDocumentFragment();
    for (const bank of banks) {
        const s = getBankStats(bank);
        const pct = s.total > 0 ? Math.round(((s.correct + s.wrong) / s.total) * 100) : 0;
        const card = document.createElement('div');
        card.className = 'bank-card';
        card.dataset.bankId = bank.id;

        const wrongBtn = s.wrong > 0 ? `<button class="bank-start-btn bank-start-wrong" data-bank-action="startWrong" data-bank-id="${bank.id}">❌ 错题重做 (${s.wrong})</button>` : '';
        const pendingBtn = s.pending > 0 ? `<button class="bank-start-btn bank-start-pending" data-bank-action="startPending" data-bank-id="${bank.id}">⏳ 继续未完成 (${s.pending})</button>` : '';

        card.innerHTML = `
            <div class="bank-card-header">
                <div class="bank-card-title">${escapeHtml(bank.name)}</div>
                <div class="bank-card-actions">
                    <button class="bank-action-btn" data-bank-action="reset" data-bank-id="${bank.id}" title="重置记录">🔄</button>
                    <button class="bank-action-btn bank-action-delete" data-bank-action="delete" data-bank-id="${bank.id}" title="删除题库">🗑️</button>
                </div>
            </div>
            <div class="bank-card-stats">
                <div class="bank-stat bank-stat-clickable" data-bank-action="viewAll" data-bank-id="${bank.id}"><span class="bank-stat-num">${s.total}</span><span class="bank-stat-label">总题数</span></div>
                <div class="bank-stat bank-stat-correct bank-stat-clickable" data-bank-action="viewCorrect" data-bank-id="${bank.id}"><span class="bank-stat-num">${s.correct}</span><span class="bank-stat-label">已完成</span></div>
                <div class="bank-stat bank-stat-wrong bank-stat-clickable" data-bank-action="viewWrong" data-bank-id="${bank.id}"><span class="bank-stat-num">${s.wrong}</span><span class="bank-stat-label">错题</span></div>
                <div class="bank-stat bank-stat-pending bank-stat-clickable" data-bank-action="viewPending" data-bank-id="${bank.id}"><span class="bank-stat-num">${s.pending}</span><span class="bank-stat-label">未完成</span></div>
            </div>
            <div class="bank-progress-bar"><div class="bank-progress-fill" style="width:${pct}%"></div></div>
            <div class="bank-card-footer">
                <button class="bank-start-btn" data-bank-action="startAll" data-bank-id="${bank.id}">📝 全部答题</button>
                ${wrongBtn}${pendingBtn}
            </div>`;

        fragment.appendChild(card);
    }
    container.replaceChildren(fragment);
}
