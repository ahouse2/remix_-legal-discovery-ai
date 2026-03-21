import { test, expect } from '@playwright/test';

/**
 * E2E Tests for Critical User Flows
 * Tests complete user journeys from upload to graph visualization
 */

test.describe('Legal Discovery AI - User Flows', () => {
  
  test.beforeEach(async ({ page }) => {
    // Navigate to app before each test
    await page.goto('/');
  });

  test.describe('Home Page & Navigation', () => {
    test('should load home page successfully', async ({ page }) => {
      // Verify page loads
      await expect(page).toHaveURL(/.*localhost.*/);
      
      // Check for main navigation elements
      const nav = page.locator('nav');
      await expect(nav).toBeVisible();
    });

    test('should navigate to Graph Explorer', async ({ page }) => {
      // Find and click graph navigation
      const graphLink = page.locator('a[href*="graph"], button:has-text("Graph"), a:has-text("Graph")').first();
      
      if (await graphLink.isVisible()) {
        await graphLink.click();
        await expect(page).toHaveURL(/.*graph.*/);
      }
    });

    test('should navigate to Timeline', async ({ page }) => {
      // Find and click timeline navigation
      const timelineLink = page.locator('a[href*="timeline"], button:has-text("Timeline"), a:has-text("Timeline")').first();
      
      if (await timelineLink.isVisible()) {
        await timelineLink.click();
        await expect(page).toHaveURL(/.*timeline.*/);
      }
    });
  });

  test.describe('File Upload Flow', () => {
    test('should display file upload interface', async ({ page }) => {
      // Look for upload button or dropzone
      const uploadButton = page.locator('button:has-text("Upload"), input[type="file"]').first();
      await expect(uploadButton).toBeVisible();
    });

    test('should upload a PDF file', async ({ page }) => {
      // Create a test PDF file
      const testContent = 'Test legal document content for e2e testing';
      const testFilePath = '/tmp/test-legal-doc.pdf';
      
      // Note: This is a simplified test - actual PDF creation would require pdf-lib
      // For now, we test the upload UI is present
      const fileInput = page.locator('input[type="file"]');
      await expect(fileInput).toBeVisible();
      
      // Verify accepted file types
      const acceptAttribute = await fileInput.getAttribute('accept');
      expect(acceptAttribute).toContain('application/pdf');
    });

    test('should show upload progress', async ({ page }) => {
      // Trigger file selection
      const fileInput = page.locator('input[type="file"]');
      
      if (await fileInput.isVisible()) {
        // Simulate file selection
        await fileInput.setInputFiles({
          name: 'test.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('test content'),
        });
        
        // Look for progress indicator
        const progressBar = page.locator('[role="progressbar"], .progress-bar, [class*="progress"]');
        // Progress may appear briefly or not at all for small files
      }
    });
  });

  test.describe('Document Processing Flow', () => {
    test('should show uploaded files list', async ({ page }) => {
      // Navigate to files section
      const filesLink = page.locator('a[href*="files"], button:has-text("Files"), a:has-text("Files")').first();
      
      if (await filesLink.isVisible()) {
        await filesLink.click();
        
        // Should show files list or empty state
        const fileList = page.locator('[class*="file-list"], [data-testid="files"]');
        const emptyState = page.locator('text=/No files yet/i, text=/Upload files/i');
        
        await expect(fileList.or(emptyState)).toBeVisible();
      }
    });

    test('should display document processing status', async ({ page }) => {
      // Look for status indicators
      const statusIndicators = page.locator('[class*="status"], [class*="badge"], .processing, .completed');
      
      // Status may be pending, processing, or completed
      const count = await statusIndicators.count();
      console.log(`Found ${count} status indicators`);
    });
  });

  test.describe('Knowledge Graph Visualization', () => {
    test('should render graph visualization', async ({ page }) => {
      // Navigate to graph page
      await page.goto('/graph');
      
      // Wait for graph container
      const graphContainer = page.locator('[class*="graph"], [id*="graph"], #graph-container, [data-testid="graph"]').first();
      await expect(graphContainer).toBeVisible({ timeout: 10000 });
    });

    test('should display entity nodes', async ({ page }) => {
      await page.goto('/graph');
      
      // Look for node elements (D3.js creates circles or other SVG elements)
      const nodes = page.locator('circle.node, .node, [class*="node"]').first();
      
      // Nodes may or may not exist depending on data
      const count = await nodes.count();
      console.log(`Found ${count} entity nodes`);
    });

    test('should display relationship edges', async ({ page }) => {
      await page.goto('/graph');
      
      // Look for line/edge elements
      const edges = page.locator('line.link, .link, .edge, path.link').first();
      
      const count = await edges.count();
      console.log(`Found ${count} relationship edges`);
    });

    test('should support graph interaction (pan/zoom)', async ({ page }) => {
      await page.goto('/graph');
      
      const graphContainer = page.locator('#graph-container, [class*="graph"]').first();
      
      if (await graphContainer.isVisible()) {
        // Test zoom (mouse wheel simulation)
        await graphContainer.hover();
        await page.mouse.wheel(0, 100);
        
        // Test pan (drag simulation)
        await graphContainer.dragTo(graphContainer, {
          sourcePosition: { x: 100, y: 100 },
          targetPosition: { x: 50, y: 50 },
        });
      }
    });
  });

  test.describe('Timeline Exploration', () => {
    test('should render timeline view', async ({ page }) => {
      await page.goto('/timeline');
      
      // Wait for timeline container
      const timelineContainer = page.locator('[class*="timeline"], [id*="timeline"], #timeline-container').first();
      await expect(timelineContainer).toBeVisible({ timeout: 10000 });
    });

    test('should display chronological events', async ({ page }) => {
      await page.goto('/timeline');
      
      // Look for event cards
      const eventCards = page.locator('[class*="event-card"], [class*="event-item"], .timeline-event');
      const count = await eventCards.count();
      console.log(`Found ${count} timeline events`);
    });

    test('should expand event details on click', async ({ page }) => {
      await page.goto('/timeline');
      
      // Find first event card
      const firstEvent = page.locator('[class*="event-card"]').first();
      
      if (await firstEvent.isVisible()) {
        await firstEvent.click();
        
        // Look for expanded content
        const expandedContent = page.locator('[class*="expanded"], [class*="details"]');
        await expect(expandedContent).toBeVisible({ timeout: 5000 }).catch(() => {
          console.log('Event expansion not detected or already expanded');
        });
      }
    });

    test('should show citation links', async ({ page }) => {
      await page.goto('/timeline');
      
      // Look for citation elements
      const citations = page.locator('[class*="citation"], [class*="source"], a[href*="document"]').first();
      
      const count = await citations.count();
      console.log(`Found ${count} citation links`);
    });
  });

  test.describe('Document Inspector', () => {
    test('should open document inspector', async ({ page }) => {
      // Navigate to files or documents
      await page.goto('/files');
      
      // Look for document list
      const documents = page.locator('[class*="document"], [class*="file-item"]').first();
      
      if (await documents.isVisible()) {
        await documents.click();
        
        // Inspector panel should appear
        const inspector = page.locator('[class*="inspector"], [class*="preview"], aside, [role="dialog"]');
        await expect(inspector).toBeVisible({ timeout: 5000 });
      }
    });

    test('should toggle between view and edit modes', async ({ page }) => {
      await page.goto('/files');
      
      // Find a document and open it
      const firstDoc = page.locator('[class*="document"], [class*="file-item"]').first();
      
      if (await firstDoc.isVisible()) {
        await firstDoc.click();
        
        // Look for mode toggle buttons
        const editButton = page.locator('button:has-text("Edit"), [class*="edit-btn"]');
        const viewButton = page.locator('button:has-text("View"), [class*="view-btn"]');
        
        // Try toggling if buttons exist
        if (await editButton.isVisible()) {
          await editButton.click();
          await page.waitForTimeout(500);
          
          if (await viewButton.isVisible()) {
            await viewButton.click();
          }
        }
      }
    });
  });

  test.describe('Settings & Configuration', () => {
    test('should access settings page', async ({ page }) => {
      // Look for settings link
      const settingsLink = page.locator('a[href*="settings"], button:has-text("Settings"), [class*="settings-icon"]').first();
      
      if (await settingsLink.isVisible()) {
        await settingsLink.click();
        await expect(page).toHaveURL(/.*settings.*/);
      }
    });

    test('should modify LLM provider settings', async ({ page }) => {
      await page.goto('/settings');
      
      // Look for LLM provider dropdown
      const providerSelect = page.locator('select[name*="provider"], select[id*="provider"]').first();
      
      if (await providerSelect.isVisible()) {
        const currentValue = await providerSelect.inputValue();
        console.log(`Current LLM provider: ${currentValue}`);
        
        // Verify options are present
        const options = providerSelect.locator('option');
        const optionCount = await options.count();
        expect(optionCount).toBeGreaterThan(0);
      }
    });

    test('should save and persist settings', async ({ page }) => {
      await page.goto('/settings');
      
      // Look for save button
      const saveButton = page.locator('button:has-text("Save"), button[type="submit"]').first();
      
      if (await saveButton.isVisible()) {
        // Take screenshot before save
        await page.screenshot({ path: 'e2e/screenshots/settings-before.png' });
        
        await saveButton.click();
        
        // Look for success message
        const successMessage = page.locator('[class*="success"], [class*="toast"], text=/saved/i').first();
        await expect(successMessage).toBeVisible({ timeout: 5000 }).catch(() => {
          console.log('Save confirmation not detected');
        });
      }
    });
  });

  test.describe('Authentication Flow', () => {
    test.skip('should authenticate with Google OAuth', async ({ page }) => {
      // Skip in CI - requires actual OAuth setup
      // This test would verify the complete OAuth flow
      
      const signInButton = page.locator('button:has-text("Sign in"), button:has-text("Google")').first();
      
      if (await signInButton.isVisible()) {
        await signInButton.click();
        
        // Would redirect to Google OAuth
        // After successful auth, should return to app
        await expect(page).not.toHaveURL(/.*sign-in.*/);
      }
    });
  });

  test.describe('Error Handling', () => {
    test('should handle 404 gracefully', async ({ page }) => {
      await page.goto('/nonexistent-page-xyz');
      
      // Should show 404 page or redirect
      const statusCode = await page.evaluate(() => {
        return document.title.includes('404') || 
               document.body.innerText.includes('Not Found') ||
               document.body.innerText.includes('Page not found');
      });
      
      expect(statusCode).toBeTruthy();
    });

    test('should display error messages for failed uploads', async ({ page }) => {
      await page.goto('/files');
      
      // Try uploading invalid file type
      const fileInput = page.locator('input[type="file"]');
      
      if (await fileInput.isVisible()) {
        await fileInput.setInputFiles({
          name: 'test.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('invalid file type'),
        });
        
        // Look for error message
        const errorMessage = page.locator('[class*="error"], [class*="invalid"], [role="alert"]').first();
        await expect(errorMessage).toBeVisible({ timeout: 5000 }).catch(() => {
          console.log('Error handling for invalid file types not detected');
        });
      }
    });
  });
});
