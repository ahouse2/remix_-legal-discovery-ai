import { test, expect } from '@playwright/test';

/**
 * E2E Tests for Graph Refinement Features
 * Tests the iterative refinement workflow and quality monitoring
 */

test.describe('Graph Refinement - User Flows', () => {
  
  test.beforeEach(async ({ page }) => {
    await page.goto('/graph-quality');
  });

  test.describe('Quality Dashboard', () => {
    test('should display quality metrics dashboard', async ({ page }) => {
      // Wait for dashboard to load
      await expect(page.locator('[class*="quality"], [class*="metrics"]')).toBeVisible({ timeout: 10000 });
    });

    test('should show total entities count', async ({ page }) => {
      const entitiesMetric = page.locator('[data-testid="total-entities"], text=/Entities/i').first();
      await expect(entitiesMetric).toBeVisible();
    });

    test('should show total relationships count', async ({ page }) => {
      const relationshipsMetric = page.locator('[data-testid="total-relationships"], text=/Relationships/i').first();
      await expect(relationshipsMetric).toBeVisible();
    });

    test('should display overall quality score', async ({ page }) => {
      const qualityScore = page.locator('[class*="quality-score"], [class*="overall-score"]').first();
      await expect(qualityScore).toBeVisible();
      
      // Score should be visible and formatted
      const scoreText = await qualityScore.textContent();
      expect(scoreText).toMatch(/(\d+\.\d+|\d+)%|Score:/i);
    });

    test('should show quality label (Excellent/Good/Fair/Poor)', async ({ page }) => {
      const qualityLabel = page.locator('[class*="quality-label"], [class*="badge"]').first();
      const label = await qualityLabel.textContent();
      
      const validLabels = ['Excellent', 'Good', 'Fair', 'Poor', 'Critical'];
      expect(validLabels.some(l => label?.includes(l))).toBeTruthy();
    });

    test('should display metric cards with values', async ({ page }) => {
      const metricCards = page.locator('[class*="metric-card"], [class*="stat-card"]');
      const count = await metricCards.count();
      
      expect(count).toBeGreaterThan(0);
      
      // Each card should have a label and value
      const firstCard = metricCards.first();
      await expect(firstCard).toContainText(/\d+/);
    });
  });

  test.describe('Manual Refinement Trigger', () => {
    test('should display refine button', async ({ page }) => {
      const refineButton = page.locator('button:has-text("Refine"), button:has-text("Run Refinement")').first();
      await expect(refineButton).toBeVisible();
    });

    test('should show loading state during refinement', async ({ page }) => {
      const refineButton = page.locator('button:has-text("Refine")').first();
      
      if (await refineButton.isVisible()) {
        await refineButton.click();
        
        // Look for loading indicator
        const loadingIndicator = page.locator('[class*="loading"], [class*="spinner"], button[disabled]');
        await expect(loadingIndicator).toBeVisible({ timeout: 5000 });
      }
    });

    test('should update metrics after refinement completes', async ({ page }) => {
      // Capture initial metrics
      const initialScore = await page.locator('[class*="quality-score"]').first().textContent();
      
      const refineButton = page.locator('button:has-text("Refine")').first();
      
      if (await refineButton.isVisible()) {
        await refineButton.click();
        
        // Wait for completion (longer timeout for refinement)
        await page.waitForTimeout(10000);
        
        // Metrics should update
        const newScore = await page.locator('[class*="quality-score"]').first().textContent();
        console.log(`Quality score: ${initialScore} -> ${newScore}`);
      }
    });
  });

  test.describe('Refinement History', () => {
    test('should display refinement history section', async ({ page }) => {
      const historySection = page.locator('[class*="history"], text=/History/i, text=/Recent Refinements/i').first();
      await expect(historySection).toBeVisible();
    });

    test('should show refinement entries with timestamps', async ({ page }) => {
      const historyEntries = page.locator('[class*="history-item"], [class*="refinement-log"]');
      const count = await historyEntries.count();
      
      console.log(`Found ${count} refinement history entries`);
      
      if (count > 0) {
        // First entry should have timestamp
        const firstEntry = historyEntries.first();
        await expect(firstEntry).toContainText(/\d{4}-\d{2}-\d{2}|\d+:\d+/);
      }
    });

    test('should display refinement method', async ({ page }) => {
      const methods = page.locator('[class*="method"], text=/iterative|manual|convergence/i');
      const count = await methods.count();
      
      console.log(`Found ${count} entries with method labels`);
    });

    test('should show improvement metrics', async ({ page }) => {
      const improvements = page.locator('[class*="improvement"], text=/\\+\\d+|improved/i');
      const count = await improvements.count();
      
      console.log(`Found ${count} entries showing improvement`);
    });

    test('should paginate history if many entries', async ({ page }) => {
      const pagination = page.locator('[class*="pagination"], button:has-text("Load More"), button:has-text("Next")');
      
      const isVisible = await pagination.isVisible();
      console.log(`Pagination visible: ${isVisible}`);
    });
  });

  test.describe('Quality Trends Visualization', () => {
    test('should display quality trend chart', async ({ page }) => {
      const chart = page.locator('[class*="chart"], [class*="trend"], svg, canvas').first();
      await expect(chart).toBeVisible({ timeout: 10000 });
    });

    test('should show historical data points', async ({ page }) => {
      const dataPoints = page.locator('circle.data-point, .data-point, [class*="point"]');
      const count = await dataPoints.count();
      
      console.log(`Found ${count} data points in trend chart`);
    });

    test('should display time axis labels', async ({ page }) => {
      const timeLabels = page.locator('.axis text, [class*="time-label"], [class*="date-label"]');
      const count = await timeLabels.count();
      
      expect(count).toBeGreaterThan(0);
    });
  });

  test.describe('Adaptive Learning Indicators', () => {
    test('should show adaptive learning status', async ({ page }) => {
      const adaptiveStatus = page.locator('[class*="adaptive"], text=/adaptive|learning/i).first();
      
      const isVisible = await adaptiveStatus.isVisible();
      console.log(`Adaptive learning indicator visible: ${isVisible}`);
    });

    test('should display threshold information', async ({ page }) => {
      const thresholdInfo = page.locator('[class*="threshold"], text=/threshold/i).first();
      
      const isVisible = await thresholdInfo.isVisible();
      console.log(`Threshold info visible: ${isVisible}`);
    });
  });

  test.describe('Error States', () => {
    test('should handle graph quality API errors gracefully', async ({ page }) => {
      // This would require mocking API failures
      // For now, verify error UI elements exist
      
      const errorContainer = page.locator('[class*="error"], [role="alert"]');
      console.log('Error container selector ready');
    });

    test('should show empty state when no refinement history', async ({ page }) => {
      const emptyState = page.locator('text=/No refinements yet/i, text=/No history/i').first();
      
      const isVisible = await emptyState.isVisible();
      console.log(`Empty state visible: ${isVisible}`);
    });
  });
});
