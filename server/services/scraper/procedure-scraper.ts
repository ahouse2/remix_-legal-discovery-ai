/**
 * Procedure Scraper - Federal and State Court Rules
 * Scrapes FRCP, local rules, standing orders from court websites
 */

import axios from 'axios';
import { load } from 'cheerio';
import { getSession } from '../neo4j.js';

interface CourtRule {
  ruleNumber: string;
  title: string;
  text: string;
  court: string;
  subsections?: CourtRuleSubsection[];
}

interface CourtRuleSubsection {
  label: string;
  text: string;
}

const RULE_SOURCES = {
  frlp: 'https://www.law.cornell.edu/rules/frcp', // Federal Rules of Civil Procedure
  frev: 'https://www.law.cornell.edu/rules/fre',   // Federal Rules of Evidence
  frap: 'https://www.law.cornell.edu/rules/frap',  // Federal Rules of Appellate Procedure
  frcrmp: 'https://www.law.cornell.edu/rules/frcrmp', // Federal Rules of Criminal Procedure
};

export async function fetchFederalRules(ruleType: 'frlp' | 'fre' | 'frap' | 'frcrmp' = 'frlp'): Promise<CourtRule[]> {
  console.log(`[Procedure] Fetching ${ruleType.toUpperCase()}...`);

  try {
    const url = RULE_SOURCES[ruleType];
    const response = await axios.get(url);
    const $ = load(response.data);
    
    const rules: CourtRule[] = [];
    
    $('.table-of-contents a, .plugin-autotoc-widget a').each((i, el) => {
      const ruleNumber = $(el).text().trim();
      const href = $(el).attr('href');
      
      if (ruleNumber.match(/Rule\s+\d+/i) && href) {
        rules.push({
          ruleNumber,
          title: ruleNumber,
          text: '',
          court: 'Federal',
          subsections: []
        });
      }
    });
    
    console.log(`[Procedure] Found ${rules.length} ${ruleType.toUpperCase()} rules`);
    return rules;
    
  } catch (error: any) {
    console.error('[Procedure] Federal rules fetch error:', error.message);
    return [];
  }
}

export async function fetchSpecificRule(
  ruleType: 'frlp' | 'fre' | 'frap' | 'frcrmp',
  ruleNumber: string
): Promise<CourtRule | null> {
  console.log(`[Procedure] Fetching ${ruleType.toUpperCase()} Rule ${ruleNumber}...`);

  try {
    const baseUrl = RULE_SOURCES[ruleType];
    const formattedRule = ruleNumber.replace(/\s+/g, '-').toLowerCase();
    const url = `${baseUrl}/${formattedRule}`;
    
    const response = await axios.get(url);
    const $ = load(response.data);
    
    const ruleText = $('.uspp-section-body, .rule-content').html() || '';
    const ruleTitle = $('h1, h2').first().text().trim();
    
    // Parse subsections
    const subsections: CourtRuleSubsection[] = [];
    $('.uspp-subsection, .subsection, ol > li').each((i, el) => {
      const label = $(el).find('.uspp-subdivision-label, strong').first().text().trim();
      const text = $(el).text().trim();
      
      if (text) {
        subsections.push({
          label: label || `(${String.fromCharCode(97 + i)})`,
          text: text.replace(label, '').trim()
        });
      }
    });
    
    const rule: CourtRule = {
      ruleNumber,
      title: ruleTitle || ruleNumber,
      text: ruleText,
      court: 'Federal',
      subsections: subsections.length > 0 ? subsections : undefined
    };
    
    console.log(`[Procedure] Retrieved ${rule.ruleNumber}`);
    return rule;
    
  } catch (error: any) {
    console.error('[Procedure] Specific rule fetch error:', error.message);
    return null;
  }
}

export async function searchLocalRules(court: string): Promise<CourtRule[]> {
  console.log(`[Procedure] Searching local rules for: ${court}...`);

  // Try to find local rules from specific court
  // This is simplified - actual implementation would need court-specific scrapers
  const courts = {
    'sdny': 'https://www.nysd.uscourts.gov/local-rules',
    'cdca': 'https://www.cacd.uscourts.gov/local-rules',
    'ndil': 'https://www.ilnd.uscourts.gov/rules-and-orders/local-rules',
    'txsd': 'https://www.txs.uscourts.gov/local-rules',
  };
  
  const courtKey = court.toLowerCase().replace(/\s+/g, '');
  const courtUrl = courts[courtKey as keyof typeof courts];
  
  if (!courtUrl) {
    console.warn(`[Procedure] No local rules URL found for: ${court}`);
    return [];
  }
  
  try {
    const response = await axios.get(courtUrl);
    const $ = load(response.data);
    
    const rules: CourtRule[] = [];
    
    $('a[href*="rule"], .local-rule').each((i, el) => {
      const ruleNumber = $(el).text().trim();
      
      if (ruleNumber.match(/rule\s+\d+/i)) {
        rules.push({
          ruleNumber,
          title: ruleNumber,
          text: '',
          court: court,
          subsections: []
        });
      }
    });
    
    console.log(`[Procedure] Found ${rules.length} local rules for ${court}`);
    return rules;
    
  } catch (error: any) {
    console.error('[Procedure] Local rules fetch error:', error.message);
    return [];
  }
}

export async function storeRuleInGraph(
  rule: CourtRule,
  ownerId: string = 'local-user'
): Promise<boolean> {
  const session = getSession();
  
  try {
    await session.run(`
      MERGE (r:CourtRule {
        ruleNumber: $ruleNumber,
        court: $court
      })
      SET r.title = $title,
          r.text = $text,
          r.subsections = $subsections,
          r.ownerId = $ownerId,
          r.scrapedAt = datetime()
      RETURN r
    `, {
      ruleNumber: rule.ruleNumber,
      court: rule.court,
      title: rule.title,
      text: rule.text,
      subsections: rule.subsections?.map(s => s.label + ': ' + s.text) || [],
      ownerId
    });

    console.log(`[Procedure] Stored ${rule.ruleNumber} (${rule.court}) in Neo4j`);
    return true;
  } catch (error: any) {
    console.error('[Procedure] Graph storage error:', error.message);
    return false;
  } finally {
    await session.close();
  }
}

export async function findRelevantRules(
  topic: string,
  court: string = 'Federal'
): Promise<CourtRule[]> {
  console.log(`[Procedure] Finding rules related to: ${topic}...`);
  
  const relevantRules: CourtRule[] = [];
  
  // Common procedural topics mapped to FRCP rules
  const topicToRuleMap: Record<string, string[]> = {
    'motion to dismiss': ['Rule 12(b)', 'Rule 12(c)'],
    'summary judgment': ['Rule 56'],
    'discovery': ['Rule 26', 'Rule 30', 'Rule 31', 'Rule 33', 'Rule 34', 'Rule 36'],
    'deposition': ['Rule 30', 'Rule 31'],
    'interrogatories': ['Rule 33'],
    'document production': ['Rule 34'],
    'expert witness': ['Rule 26(a)(2)', 'Rule 702'],
    'class action': ['Rule 23'],
    'injunction': ['Rule 65'],
    'appeal': ['FRAP 3', 'FRAP 4'],
  };
  
  const lowerTopic = topic.toLowerCase();
  
  for (const [key, rules] of Object.entries(topicToRuleMap)) {
    if (lowerTopic.includes(key)) {
      for (const ruleNum of rules) {
        const ruleType = ruleNum.includes('FRAP') ? 'frap' : 'frlp';
        const cleanRuleNum = ruleNum.replace('FRAP ', '');
        const rule = await fetchSpecificRule(ruleType, cleanRuleNum);
        if (rule) relevantRules.push(rule);
      }
    }
  }
  
  // If no specific rules found, fetch general FRCP
  if (relevantRules.length === 0 && court === 'Federal') {
    const allRules = await fetchFederalRules('frlp');
    relevantRules.push(...allRules.slice(0, 10)); // Top 10 most common rules
  }
  
  console.log(`[Procedure] Found ${relevantRules.length} relevant rules`);
  return relevantRules;
}
