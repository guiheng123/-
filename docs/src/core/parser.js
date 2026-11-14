// Format parser for preset and user-defined question layouts.

import { normalizeQuestions } from './dataProcessor.js';

function createParser(config) {
    const optionRe = config.optionPattern ? new RegExp(config.optionPattern, 'i') : null;
    const questionRe = config.questionPattern ? new RegExp(config.questionPattern, 'i') : null;
    const answerRe = config.answerPattern ? new RegExp(config.answerPattern, 'i') : null;
    const explanationRe = config.explanationPattern ? new RegExp(config.explanationPattern, 'i') : null;
    const separatorRe = config.separatorPattern ? new RegExp(config.separatorPattern, 'm') : null;
    const blankLineTokens = new Set(['\n\n', String.raw`\n\n`, '空行']);

    return {
        hasBlankLineSeparator: Array.isArray(config.separators)
            && config.separators.some(separator => blankLineTokens.has(separator)),
        isSeparator(line) {
            const trimmed = line.trim();
            return !!(separatorRe && separatorRe.test(line))
                || !!(config.separators && config.separators.some(separator => !blankLineTokens.has(separator) && trimmed === separator));
        },
        isQuestion(line) {
            const trimmed = line.trim();
            if (config.questionMarkers?.length) return config.questionMarkers.some(marker => trimmed.startsWith(marker));
            return !!(questionRe && questionRe.test(trimmed));
        },
        getQuestionText(line) {
            const trimmed = line.trim();
            for (const marker of config.questionMarkers || []) {
                if (trimmed.startsWith(marker)) return trimmed.slice(marker.length).trim();
            }
            if (questionRe) {
                const match = trimmed.match(questionRe);
                if (match?.[1] !== undefined) return String(match[1]).trim();
                return trimmed.replace(questionRe, '').trim();
            }
            return trimmed;
        },
        isOption(line) {
            return !!(optionRe && optionRe.test(line.trim()));
        },
        getOptionText(line) {
            const trimmed = line.trim();
            if (!optionRe) return trimmed;
            const match = trimmed.match(optionRe);
            if (match?.[1] !== undefined) return String(match[1]).trim();
            return trimmed.replace(optionRe, '').trim();
        },
        getOptionLetter(line) {
            return line.trim().match(/^[A-Da-d]/)?.[0].toUpperCase() || null;
        },
        matchMarker(line, markers) {
            const trimmed = line.trim();
            const lower = trimmed.toLowerCase();
            for (const marker of markers || []) {
                if (lower.startsWith(marker.toLowerCase())) return trimmed.slice(marker.length).trim();
            }
            return null;
        },
        isAnswer(line) {
            return this.matchMarker(line, config.answerMarkers) !== null || !!(answerRe && answerRe.test(line));
        },
        getAnswer(line) {
            const value = this.matchMarker(line, config.answerMarkers);
            if (value !== null) return value.toUpperCase().charAt(0) || null;
            if (!answerRe) return null;
            const match = line.match(answerRe);
            const answer = match?.[1] || line.replace(answerRe, '').trim();
            return answer ? answer.toUpperCase().charAt(0) : null;
        },
        isExplanation(line) {
            return this.matchMarker(line, config.explanationMarkers) !== null
                || !!(explanationRe && explanationRe.test(line));
        },
        getExplanation(line) {
            const value = this.matchMarker(line, config.explanationMarkers);
            if (value !== null) return value;
            if (!explanationRe) return line.trim();
            const match = line.match(explanationRe);
            return match?.[1] !== undefined ? String(match[1]).trim() : line.replace(explanationRe, '').trim();
        }
    };
}

export function parseTextWithConfig(text, config) {
    if (typeof text !== 'string' || !text.trim() || !config || typeof config !== 'object') return [];

    let parser;
    try {
        parser = createParser(config);
    } catch (error) {
        console.error('解析器配置错误:', error);
        return [];
    }

    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const markerlessQuestions = !config.questionMarkers?.length && !config.questionPattern;
    const newline = String.fromCharCode(10);
    const parsed = [];
    let current = null;
    let lastField = null;
    let pendingQuestionLines = [];

    const saveCurrent = () => {
        if (current?.question && current.options.length >= 2 && current.answer) {
            parsed.push({ ...current, options: current.options.map(option => ({ ...option })) });
        }
    };
    const startQuestion = question => {
        saveCurrent();
        current = { question, options: [], answer: null, explanation: '' };
        lastField = 'question';
    };
    const appendContinuation = value => {
        if (!current || !value) return;
        if (lastField === 'question' && current.options.length === 0) {
            current.question += `${newline}${value}`;
        } else if (lastField === 'option' && current.options.length) {
            current.options[current.options.length - 1].text += `${newline}${value}`;
        } else if (lastField === 'explanation') {
            current.explanation += `${newline}${value}`;
        }
    };

    const flushPendingExplanation = () => {
        if (!current || !pendingQuestionLines.length) return;
        if (lastField === 'explanation' || lastField === 'answer') {
            const pending = pendingQuestionLines.join(newline);
            current.explanation = current.explanation ? `${current.explanation}${newline}${pending}` : pending;
        }
        pendingQuestionLines = [];
    };

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex];
        const trimmed = line.trim();
        if (!trimmed) {
            if (parser.hasBlankLineSeparator) {
                flushPendingExplanation();
                saveCurrent();
                current = null;
                lastField = null;
            }
            continue;
        }

        if (parser.isSeparator(line)) {
            flushPendingExplanation();
            saveCurrent();
            current = null;
            lastField = null;
            continue;
        }

        if (parser.isQuestion(line)) {
            flushPendingExplanation();
            pendingQuestionLines = [];
            startQuestion(parser.getQuestionText(line));
            continue;
        }

        if (parser.isOption(line)) {
            if (markerlessQuestions && (!current || current.answer) && pendingQuestionLines.length) {
                if (current?.answer && ['answer', 'explanation'].includes(lastField) && pendingQuestionLines.length > 1) {
                    const explanationLines = pendingQuestionLines.slice(0, -1);
                    const explanation = explanationLines.join(newline);
                    current.explanation = current.explanation
                        ? `${current.explanation}${newline}${explanation}`
                        : explanation;
                    pendingQuestionLines = pendingQuestionLines.slice(-1);
                }
                saveCurrent();
                current = {
                    question: pendingQuestionLines.join(newline).replace(/^\d+[.、]\s*/, ''),
                    options: [],
                    answer: null,
                    explanation: ''
                };
                pendingQuestionLines = [];
                lastField = 'question';
            }
            if (current) {
                current.options.push({ letter: parser.getOptionLetter(line), text: parser.getOptionText(line) });
                lastField = 'option';
            }
            continue;
        }

        if (parser.isAnswer(line)) {
            if (current) current.answer = parser.getAnswer(line);
            lastField = 'answer';
            continue;
        }

        if (parser.isExplanation(line)) {
            if (current) {
                const explanation = parser.getExplanation(line);
                current.explanation = current.explanation ? `${current.explanation}${newline}${explanation}` : explanation;
                lastField = 'explanation';
            }
            continue;
        }

        if (markerlessQuestions && (!current || current.answer)) {
            let nextIndex = lineIndex + 1;
            while (nextIndex < lines.length && !lines[nextIndex].trim()) nextIndex++;
            if (current?.answer && nextIndex < lines.length && parser.isOption(lines[nextIndex])) {
                pendingQuestionLines.push(trimmed);
            } else if (current?.answer) {
                const continuation = [...pendingQuestionLines, trimmed].join(newline);
                current.explanation = current.explanation ? `${current.explanation}${newline}${continuation}` : continuation;
                pendingQuestionLines = [];
                lastField = 'explanation';
            } else {
                pendingQuestionLines.push(trimmed);
            }
            continue;
        }
        appendContinuation(trimmed);
    }

    saveCurrent();
    return normalizeQuestions(parsed);
}
