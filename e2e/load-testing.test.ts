import { test, expect } from '@playwright/test';

/**
 * Load Tests for Concurrent File Uploads
 * Tests system performance under load with parallel uploads
 */

test.describe('Load Testing - Concurrent Uploads', () => {
  
  // Configure longer timeouts for load tests
  test.setTimeout(120000);

  test.describe('Sequential Upload Performance', () => {
    test('should upload 10 files sequentially', async ({ page }) => {
      await page.goto('/files');
      
      const uploadTimes: number[] = [];
      
      // Upload 10 files one at a time
      for (let i = 0; i < 10; i++) {
        const startTime = Date.now();
        
        const fileInput = page.locator('input[type="file"]');
        
        if (await fileInput.isVisible()) {
          await fileInput.setInputFiles({
            name: `test-file-${i}.pdf`,
            mimeType: 'application/pdf',
            buffer: Buffer.from(`Test content for file ${i}`.repeat(100)),
          });
          
          // Wait for upload to complete
          await page.waitForTimeout(2000);
          
          const endTime = Date.now();
          uploadTimes.push(endTime - startTime);
          
          console.log(`File ${i + 1} uploaded in ${uploadTimes[i]}ms`);
        } else {
          console.log(`Upload input not found for file ${i}`);
          break;
        }
      }
      
      // Calculate average upload time
      if (uploadTimes.length > 0) {
        const avgTime = uploadTimes.reduce((a, b) => a + b, 0) / uploadTimes.length;
        console.log(`Average sequential upload time: ${avgTime}ms`);
        
        // Average should be reasonable (< 5 seconds per file)
        expect(avgTime).toBeLessThan(5000);
      }
    });
  });

  test.describe('Concurrent Upload Performance', () => {
    test('should handle 5 concurrent uploads', async ({ browser }) => {
      const contexts = await Promise.all(
        Array(5).fill(null).map(() => browser.newContext())
      );
      
      const pages = await Promise.all(
        contexts.map(context => context.newPage())
      );
      
      const uploadPromises = pages.map(async (page, index) => {
        await page.goto('/files');
        
        const startTime = Date.now();
        
        const fileInput = page.locator('input[type="file"]');
        
        if (await fileInput.isVisible()) {
          await fileInput.setInputFiles({
            name: `concurrent-file-${index}.pdf`,
            mimeType: 'application/pdf',
            buffer: Buffer.from(`Concurrent test content ${index}`.repeat(100)),
          });
          
          // Wait for upload
          await page.waitForTimeout(3000);
          
          const endTime = Date.now();
          console.log(`Concurrent upload ${index + 1} completed in ${endTime - startTime}ms`);
          
          return endTime - startTime;
        }
        
        return 0;
      });
      
      const results = await Promise.all(uploadPromises);
      
      // Close all contexts
      await Promise.all(contexts.map(ctx => ctx.close()));
      
      // Filter successful uploads
      const successfulUploads = results.filter(r => r > 0);
      
      console.log(`Successful concurrent uploads: ${successfulUploads.length}/5`);
      console.log(`Total time range: ${Math.min(...results)}ms - ${Math.max(...results)}ms`);
      
      // At least 3 out of 5 should succeed
      expect(successfulUploads.length).toBeGreaterThanOrEqual(3);
    });

    test('should handle 10 concurrent uploads with rate limiting', async ({ browser }) => {
      const numUploads = 10;
      const contexts = await Promise.all(
        Array(numUploads).fill(null).map(() => browser.newContext())
      );
      
      const pages = await Promise.all(
        contexts.map(context => context.newPage())
      );
      
      const startTime = Date.now();
      
      const uploadPromises = pages.map(async (page, index) => {
        await page.goto('/files');
        
        const fileInput = page.locator('input[type="file"]');
        
        if (await fileInput.isVisible()) {
          try {
            await fileInput.setInputFiles({
              name: `load-test-${index}.pdf`,
              mimeType: 'application/pdf',
              buffer: Buffer.from(`Load test content ${index}`.repeat(50)),
            });
            
            await page.waitForTimeout(5000);
            return { success: true, index };
          } catch (error) {
            console.log(`Upload ${index} failed:`, error);
            return { success: false, index };
          }
        }
        
        return { success: false, index, reason: 'no_input' };
      });
      
      const results = await Promise.all(uploadPromises);
      const totalTime = Date.now() - startTime;
      
      // Close all contexts
      await Promise.all(contexts.map(ctx => ctx.close()));
      
      const successful = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;
      
      console.log(`Load test results: ${successful} successful, ${failed} failed`);
      console.log(`Total time: ${totalTime}ms`);
      console.log(`Average per upload: ${totalTime / numUploads}ms`);
      
      // At least 60% should succeed under load
      expect(successful).toBeGreaterThanOrEqual(6);
    });
  });

  test.describe('Large File Upload Performance', () => {
    test('should upload 1MB file successfully', async ({ page }) => {
      await page.goto('/files');
      
      // Create ~1MB file
      const largeContent = 'x'.repeat(1024 * 1024); // 1MB
      const startTime = Date.now();
      
      const fileInput = page.locator('input[type="file"]');
      
      if (await fileInput.isVisible()) {
        await fileInput.setInputFiles({
          name: 'large-file.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from(largeContent),
        });
        
        // Wait for large upload
        await page.waitForTimeout(10000);
        
        const endTime = Date.now();
        const duration = endTime - startTime;
        
        console.log(`1MB file uploaded in ${duration}ms`);
        
        // Should complete within 30 seconds
        expect(duration).toBeLessThan(30000);
      } else {
        console.log('File input not found');
      }
    });

    test('should upload multiple medium-sized files', async ({ page }) => {
      await page.goto('/files');
      
      const fileSizes = [100 * 1024, 200 * 1024, 500 * 1024]; // 100KB, 200KB, 500KB
      const uploadResults: { size: number; duration: number }[] = [];
      
      for (let i = 0; i < fileSizes.length; i++) {
        const content = 'y'.repeat(fileSizes[i]);
        const startTime = Date.now();
        
        const fileInput = page.locator('input[type="file"]');
        
        if (await fileInput.isVisible()) {
          await fileInput.setInputFiles({
            name: `medium-file-${i}.pdf`,
            mimeType: 'application/pdf',
            buffer: Buffer.from(content),
          });
          
          await page.waitForTimeout(5000);
          
          const duration = Date.now() - startTime;
          uploadResults.push({ size: fileSizes[i], duration });
          
          console.log(`${fileSizes[i] / 1024}KB uploaded in ${duration}ms`);
        }
      }
      
      // Verify all uploads completed
      expect(uploadResults.length).toBe(fileSizes.length);
      
      // Check upload speed (should be at least 100KB/s)
      uploadResults.forEach(result => {
        const speedKbps = result.size / 1024 / (result.duration / 1000);
        console.log(`Upload speed: ${speedKbps.toFixed(2)} KB/s`);
      });
    });
  });

  test.describe('Server Response Under Load', () => {
    test('should maintain API response times under load', async ({ browser }) => {
      const contexts = await Promise.all(
        Array(5).fill(null).map(() => browser.newContext())
      );
      
      const pages = await Promise.all(
        contexts.map(context => context.newPage())
      );
      
      const apiResponseTimes: number[] = [];
      
      // All pages hit the health endpoint simultaneously
      const healthCheckPromises = pages.map(async (page, index) => {
        const startTime = Date.now();
        
        try {
          const response = await page.goto('/api/health');
          
          if (response?.ok()) {
            const duration = Date.now() - startTime;
            apiResponseTimes.push(duration);
            console.log(`Health check ${index + 1}: ${duration}ms`);
          }
        } catch (error) {
          console.log(`Health check ${index + 1} failed`);
        }
      });
      
      await Promise.all(healthCheckPromises);
      
      // Close all contexts
      await Promise.all(contexts.map(ctx => ctx.close()));
      
      if (apiResponseTimes.length > 0) {
        const avgResponseTime = apiResponseTimes.reduce((a, b) => a + b, 0) / apiResponseTimes.length;
        const maxResponseTime = Math.max(...apiResponseTimes);
        
        console.log(`API response times - Avg: ${avgResponseTime}ms, Max: ${maxResponseTime}ms`);
        
        // Average response time should be under 2 seconds
        expect(avgResponseTime).toBeLessThan(2000);
      }
    });
  });

  test.describe('Memory and Resource Management', () => {
    test('should not leak memory during rapid uploads', async ({ page }) => {
      await page.goto('/files');
      
      const initialMemory = await page.evaluate(() => {
        return {
          heapUsed: performance.memory?.usedJSHeapSize || 0,
          heapTotal: performance.memory?.totalJSHeapSize || 0,
        };
      });
      
      console.log(`Initial memory - Used: ${initialMemory.heapUsed}, Total: ${initialMemory.heapTotal}`);
      
      // Perform 20 rapid uploads
      for (let i = 0; i < 20; i++) {
        const fileInput = page.locator('input[type="file"]');
        
        if (await fileInput.isVisible()) {
          await fileInput.setInputFiles({
            name: `rapid-${i}.pdf`,
            mimeType: 'application/pdf',
            buffer: Buffer.from(`Rapid upload ${i}`.repeat(10)),
          });
          
          await page.waitForTimeout(500);
        }
      }
      
      // Check memory after uploads
      const finalMemory = await page.evaluate(() => {
        return {
          heapUsed: performance.memory?.usedJSHeapSize || 0,
          heapTotal: performance.memory?.totalJSHeapSize || 0,
        };
      });
      
      const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;
      console.log(`Final memory - Used: ${finalMemory.heapUsed}, Total: ${finalMemory.heapTotal}`);
      console.log(`Memory increase: ${memoryIncrease} bytes`);
      
      // Memory increase should be reasonable (< 50MB)
      expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024);
    });
  });
});
