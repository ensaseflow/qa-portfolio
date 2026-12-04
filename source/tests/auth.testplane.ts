import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, beforeEach } from 'testplane';

const mode = process.env.QA_RUN_MODE || 'fixed';
const evidence = path.resolve('evidence', mode);
fs.mkdirSync(evidence, { recursive: true });

describe('Pocket QA — session lifecycle', () => {
  beforeEach(async ({ browser }) => {
    await browser.url('/');
    await browser.deleteCookies();
    await browser.refresh();
    await browser.$('#login-view').waitForDisplayed();
  });

  it('UI-01: valid login and session persistence after refresh', async ({ browser }) => {
    await browser.$('#email').setValue('qa@example.test');
    await browser.$('#password').setValue('DemoPass123!');
    await browser.$('#login-button').click();
    await browser.$('#account-view').waitForDisplayed();
    assert.equal(await browser.$('#account-email').getText(), 'qa@example.test');
    await browser.refresh();
    await browser.$('#account-view').waitForDisplayed();
    assert.equal(await browser.$('#account-email').getText(), 'qa@example.test');
    const layout = await browser.execute(() => ({
      width: innerWidth, height: innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth
    }));
    assert.equal(layout.width, 390);
    assert.equal(layout.height, 844);
    assert.ok(layout.scrollWidth <= layout.viewportWidth, 'No horizontal page overflow');
    const observation = { browser: browser.capabilities.browserName, browserVersion: browser.capabilities.browserVersion, layout };
    fs.writeFileSync(path.join(evidence, 'browser.json'), JSON.stringify(observation, null, 2));
    await browser.saveScreenshot(path.join(evidence, '01-authenticated.png'));
  });

  it('UI-02: wrong password is rejected without opening account', async ({ browser }) => {
    await browser.$('#email').setValue('qa@example.test');
    await browser.$('#password').setValue('WrongPass');
    await browser.$('#login-button').click();
    await browser.$('#error').waitForDisplayed();
    assert.equal(await browser.$('#error').getText(), 'Неверный email или пароль.');
    assert.equal(await browser.$('#account-view').isDisplayed(), false);
    await browser.saveScreenshot(path.join(evidence, '02-wrong-password.png'));
  });

  it('UI-03: native required validation blocks empty credentials', async ({ browser }) => {
    await browser.$('#login-button').click();
    const validity = await browser.execute(() => ({
      emailMissing: (document.querySelector('#email') as HTMLInputElement).validity.valueMissing,
      passwordMissing: (document.querySelector('#password') as HTMLInputElement).validity.valueMissing,
      formValid: (document.querySelector('#login-form') as HTMLFormElement).checkValidity()
    }));
    assert.deepEqual(validity, { emailMissing: true, passwordMissing: true, formValid: false });
    assert.equal(await browser.$('#account-view').isDisplayed(), false);
    await browser.saveScreenshot(path.join(evidence, '03-required-fields.png'));
  });

  it('UI-04: logout followed by refresh keeps the user signed out', async ({ browser }) => {
    await browser.$('#email').setValue('qa@example.test');
    await browser.$('#password').setValue('DemoPass123!');
    await browser.$('#login-button').click();
    await browser.$('#account-view').waitForDisplayed();
    await browser.$('#logout-button').click();
    await browser.$('#login-view').waitForDisplayed();
    await browser.saveScreenshot(path.join(evidence, '04-after-logout.png'));
    await browser.refresh();
    // Wait for either outcome, then capture the actual UI before the assertion.
    await browser.$('#loading').waitForDisplayed({ reverse: true });
    await browser.saveScreenshot(path.join(evidence, '05-after-logout-refresh.png'));
    assert.equal(await browser.$('#account-view').isDisplayed(), false,
      'After logout and reload the account must stay inaccessible');
    assert.equal(await browser.$('#login-view').isDisplayed(), true);
  });
});
