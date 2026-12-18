import type {
  Company,
  CompanySignal,
  CompanyTechnology,
  ICPMatchResult,
  ICPProfile,
} from '../../src/types/gtm.ts';

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function listMatchesText(targets: string[], text: string): string[] {
  if (!targets.length || !text.trim()) return [];
  const lowerText = text.toLowerCase();
  return targets.filter((t) => lowerText.includes(normalizeToken(t)));
}

function listIntersects(targets: string[], candidateValues: string[]): string[] {
  if (!targets.length || !candidateValues.length) return [];
  const normalizedCandidates = candidateValues.map(normalizeToken);
  return targets.filter((target) => {
    const t = normalizeToken(target);
    return normalizedCandidates.some((c) => c === t || c.includes(t) || t.includes(c));
  });
}

export function evaluateCompanyAgainstIcp(
  company: Company,
  profile: ICPProfile,
  technologies: CompanyTechnology[] = [],
  signals: CompanySignal[] = [],
): ICPMatchResult {
  const matchingCriteria: Array<{ criterion: string; detail: string; weight: number }> = [];
  const missingCriteria: Array<{ criterion: string; detail: string }> = [];
  const qualificationReasons: string[] = [];
  const disqualificationReasons: string[] = [];

  const criteriaWeights = {
    industry: 12,
    aiCategory: 14,
    stage: 12,
    employeeCount: 8,
    geography: 8,
    techStack: 14,
    hiringSignals: 10,
    engineeringTeamSize: 6,
    infrastructureNeeds: 8,
    painPoints: 8,
  };

  let earnedWeight = 0;
  let totalPossibleWeight = 0;

  // 1. Target Industry
  if (profile.targetIndustries.length > 0) {
    totalPossibleWeight += criteriaWeights.industry;
    const matches = listIntersects(profile.targetIndustries, [company.industry, company.aiCategory]);
    if (matches.length > 0) {
      earnedWeight += criteriaWeights.industry;
      matchingCriteria.push({
        criterion: 'Target Industry',
        detail: `Matches: ${matches.join(', ')}`,
        weight: criteriaWeights.industry,
      });
      qualificationReasons.push(`Operates in target industry (${company.industry}).`);
    } else {
      missingCriteria.push({
        criterion: 'Target Industry',
        detail: `Company industry "${company.industry}" not in [${profile.targetIndustries.join(', ')}]`,
      });
      disqualificationReasons.push(`Industry "${company.industry}" falls outside defined ICP industries.`);
    }
  }

  // 2. AI Product Category
  if (profile.aiCategories.length > 0) {
    totalPossibleWeight += criteriaWeights.aiCategory;
    const matches = listIntersects(profile.aiCategories, [company.aiCategory, company.aiInvolvement, company.description]);
    if (matches.length > 0) {
      earnedWeight += criteriaWeights.aiCategory;
      matchingCriteria.push({
        criterion: 'AI Product Category',
        detail: `Aligned with: ${matches.join(', ')}`,
        weight: criteriaWeights.aiCategory,
      });
      qualificationReasons.push(`Core product aligns with ${company.aiCategory}.`);
    } else {
      missingCriteria.push({
        criterion: 'AI Product Category',
        detail: `No direct match to [${profile.aiCategories.join(', ')}]`,
      });
    }
  }

  // 3. Company Stage
  if (profile.targetStages.length > 0) {
    totalPossibleWeight += criteriaWeights.stage;
    if (!company.companyStage || company.companyStage === 'Unknown') {
      missingCriteria.push({
        criterion: 'Company Stage',
        detail: 'Company funding/maturity stage is currently unverified or unknown.',
      });
    } else {
      const matches = listIntersects(profile.targetStages, [company.companyStage]);
      if (matches.length > 0) {
        earnedWeight += criteriaWeights.stage;
        matchingCriteria.push({
          criterion: 'Company Stage',
          detail: `Stage "${company.companyStage}" matches ICP`,
          weight: criteriaWeights.stage,
        });
        qualificationReasons.push(`Company stage (${company.companyStage}) fits buying readiness window.`);
      } else {
        missingCriteria.push({
          criterion: 'Company Stage',
          detail: `Stage "${company.companyStage}" outside target [${profile.targetStages.join(', ')}]`,
        });
        disqualificationReasons.push(`Stage (${company.companyStage}) differs from ICP target stages.`);
      }
    }
  }

  // 4. Employee Count
  if (profile.employeeRanges.length > 0) {
    totalPossibleWeight += criteriaWeights.employeeCount;
    if (!company.employeeRange || company.employeeRange === 'Unknown') {
      missingCriteria.push({
        criterion: 'Employee Count',
        detail: 'Headcount range unavailable.',
      });
    } else {
      const matches = listIntersects(profile.employeeRanges, [company.employeeRange]);
      if (matches.length > 0) {
        earnedWeight += criteriaWeights.employeeCount;
        matchingCriteria.push({
          criterion: 'Employee Count',
          detail: `Headcount range ${company.employeeRange} fits ICP`,
          weight: criteriaWeights.employeeCount,
        });
      } else {
        missingCriteria.push({
          criterion: 'Employee Count',
          detail: `Headcount ${company.employeeRange} outside [${profile.employeeRanges.join(', ')}]`,
        });
      }
    }
  }

  // 5. Geographic Market
  if (profile.geographies.length > 0) {
    totalPossibleWeight += criteriaWeights.geography;
    const matches = listIntersects(profile.geographies, [company.geography, company.headquarters]);
    if (matches.length > 0) {
      earnedWeight += criteriaWeights.geography;
      matchingCriteria.push({
        criterion: 'Geographic Market',
        detail: `Region ${company.geography} matches target market`,
        weight: criteriaWeights.geography,
      });
    } else {
      missingCriteria.push({
        criterion: 'Geographic Market',
        detail: `Geography "${company.geography}" outside [${profile.geographies.join(', ')}]`,
      });
    }
  }

  // 6. Technology Stack
  if (profile.requiredTechStack.length > 0) {
    totalPossibleWeight += criteriaWeights.techStack;
    const techNames = technologies.map((t) => t.technologyName);
    const matches = listIntersects(profile.requiredTechStack, techNames);
    if (matches.length > 0) {
      const ratio = Math.min(1, matches.length / Math.min(3, profile.requiredTechStack.length));
      const pts = Math.round(criteriaWeights.techStack * ratio);
      earnedWeight += pts;
      matchingCriteria.push({
        criterion: 'Technology Stack',
        detail: `Matched ${matches.length} technologies (${matches.join(', ')})`,
        weight: pts,
      });
      qualificationReasons.push(`Documented stack overlaps on ${matches.join(', ')}.`);
    } else {
      missingCriteria.push({
        criterion: 'Technology Stack',
        detail: techNames.length
          ? `Recorded stack (${techNames.join(', ')}) does not overlap target technologies`
          : 'No verified or inferred technologies recorded yet',
      });
    }
  }

  // 7. Hiring Activity
  if (profile.hiringSignalsRequired.length > 0) {
    totalPossibleWeight += criteriaWeights.hiringSignals;
    const currentSignalsText = signals
      .filter((s) => s.isCurrent)
      .map((s) => `${s.signalType} ${s.title} ${s.description}`)
      .join(' ');
    const combinedHiring = `${company.hiringSummary} ${currentSignalsText}`;
    const matches = listMatchesText(profile.hiringSignalsRequired, combinedHiring);
    if (matches.length > 0) {
      earnedWeight += criteriaWeights.hiringSignals;
      matchingCriteria.push({
        criterion: 'Hiring Activity',
        detail: `Active hiring indicators: ${matches.join(', ')}`,
        weight: criteriaWeights.hiringSignals,
      });
      qualificationReasons.push(`Hiring activity aligns with ${matches.join(', ')}.`);
    } else {
      missingCriteria.push({
        criterion: 'Hiring Activity',
        detail: company.hiringSummary
          ? 'Current hiring notes do not match target role keywords'
          : 'No active hiring signal verified',
      });
    }
  }

  // 8. Engineering Team Size
  if (profile.engineeringTeamSizes.length > 0) {
    totalPossibleWeight += criteriaWeights.engineeringTeamSize;
    if (!company.engineeringTeamSize || company.engineeringTeamSize === 'Unknown') {
      missingCriteria.push({
        criterion: 'Engineering Team Size',
        detail: 'Engineering headcount estimate unavailable.',
      });
    } else {
      const matches = listIntersects(profile.engineeringTeamSizes, [company.engineeringTeamSize]);
      if (matches.length > 0) {
        earnedWeight += criteriaWeights.engineeringTeamSize;
        matchingCriteria.push({
          criterion: 'Engineering Team Size',
          detail: `Engineering org (${company.engineeringTeamSize}) fits target range`,
          weight: criteriaWeights.engineeringTeamSize,
        });
      } else {
        missingCriteria.push({
          criterion: 'Engineering Team Size',
          detail: `Engineering org (${company.engineeringTeamSize}) outside [${profile.engineeringTeamSizes.join(', ')}]`,
        });
      }
    }
  }

  // 9. Infrastructure Requirements
  if (profile.infrastructureRequirements.length > 0) {
    totalPossibleWeight += criteriaWeights.infrastructureNeeds;
    const matches = listMatchesText(
      profile.infrastructureRequirements,
      `${company.infrastructureNeeds} ${company.description}`,
    );
    if (matches.length > 0) {
      earnedWeight += criteriaWeights.infrastructureNeeds;
      matchingCriteria.push({
        criterion: 'Infrastructure Requirements',
        detail: `Detected needs: ${matches.join(', ')}`,
        weight: criteriaWeights.infrastructureNeeds,
      });
    } else {
      missingCriteria.push({
        criterion: 'Infrastructure Requirements',
        detail: 'No matching infrastructure requirement documented',
      });
    }
  }

  // 10. Potential Technical Pain Points
  if (profile.painPoints.length > 0) {
    totalPossibleWeight += criteriaWeights.painPoints;
    const matches = listMatchesText(
      profile.painPoints,
      `${company.technicalPainPoints} ${company.infrastructureNeeds}`,
    );
    if (matches.length > 0) {
      earnedWeight += criteriaWeights.painPoints;
      matchingCriteria.push({
        criterion: 'Technical Pain Points',
        detail: `Relevant challenges: ${matches.join(', ')}`,
        weight: criteriaWeights.painPoints,
      });
      qualificationReasons.push(`Exhibits relevant technical challenges (${matches.join(', ')}).`);
    } else {
      missingCriteria.push({
        criterion: 'Technical Pain Points',
        detail: 'No aligned technical pain point verified yet',
      });
    }
  }

  const matchPercentage =
    totalPossibleWeight > 0 ? Math.round((earnedWeight / totalPossibleWeight) * 100) : 0;

  if (matchPercentage < 50 && disqualificationReasons.length === 0) {
    disqualificationReasons.push(
      `Overall ICP coverage is ${matchPercentage}% due to missing or unaligned criteria.`,
    );
  }

  return {
    companyId: company.id,
    icpProfileId: profile.id,
    icpProfileName: profile.name,
    matchPercentage,
    matchingCriteria,
    missingCriteria,
    qualificationReasons,
    disqualificationReasons,
    evaluatedAt: new Date().toISOString(),
  };
}
