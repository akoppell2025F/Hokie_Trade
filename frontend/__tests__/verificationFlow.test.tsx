/**
 * User-interaction tests for the sign-in screens in App.tsx.
 * They render the real app, type and tap like a student would, and check
 * what appears on screen. The API client is mocked, so no server is needed.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import App from '../src/App';
import { sendCode, verifyCode, type ApiResult } from '../src/api/verificationApi';

jest.mock('../src/api/verificationApi', () => ({
  sendCode: jest.fn(),
  verifyCode: jest.fn(),
}));

const mockSendCode = sendCode as jest.MockedFunction<typeof sendCode>;
const mockVerifyCode = verifyCode as jest.MockedFunction<typeof verifyCode>;

const WRONG_CODE = 'That code is wrong or has expired. Check it or request a new one.';

beforeEach(() => {
  mockSendCode.mockReset().mockResolvedValue({ ok: true });
  mockVerifyCode.mockReset().mockResolvedValue({ ok: true });
});

afterEach(() => {
  jest.useRealTimers();
});

// Type an email on the login screen, tap Send code, and wait for the verify screen.
const goToVerifyScreen = async (email = 'hokie@vt.edu') => {
  fireEvent.changeText(screen.getByPlaceholderText('yourname@vt.edu'), email);
  fireEvent.press(screen.getByText('Send code'));
  await screen.findByText('Check your inbox');
};

const enterCode = (code: string) => {
  fireEvent.changeText(screen.getByPlaceholderText('123456'), code);
  fireEvent.press(screen.getByText('Verify'));
};

describe('login screen', () => {
  test('a non-VT email shows an error and does not call the server', () => {
    render(<App />);
    fireEvent.changeText(screen.getByPlaceholderText('yourname@vt.edu'), 'hokie@gmail.com');
    fireEvent.press(screen.getByText('Send code'));

    expect(screen.getByText('Enter a valid VT email ending in @vt.edu to get a code.')).toBeTruthy();
    expect(mockSendCode).not.toHaveBeenCalled();
  });

  test('a VT email asks the server for a code and opens the verify screen', async () => {
    render(<App />);
    await goToVerifyScreen('  Hokie@vt.edu ');

    expect(mockSendCode).toHaveBeenCalledWith('Hokie@vt.edu');
    expect(screen.getByText('We sent a 6-digit code to Hokie@vt.edu.')).toBeTruthy();
  });

  test('shows "Sending…" and ignores extra taps while the request is running', async () => {
    let finish: (result: ApiResult) => void = () => {};
    mockSendCode.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<App />);

    fireEvent.changeText(screen.getByPlaceholderText('yourname@vt.edu'), 'hokie@vt.edu');
    fireEvent.press(screen.getByText('Send code'));

    expect(await screen.findByText('Sending…')).toBeTruthy();
    fireEvent.press(screen.getByText('Sending…'));
    expect(mockSendCode).toHaveBeenCalledTimes(1);

    await act(async () => finish({ ok: true }));
    expect(await screen.findByText('Check your inbox')).toBeTruthy();
  });

  test('a server error is shown and the student stays on the login screen', async () => {
    mockSendCode.mockResolvedValue({
      ok: false,
      error: "We couldn't send the email right now. Try again in a minute.",
    });
    render(<App />);

    fireEvent.changeText(screen.getByPlaceholderText('yourname@vt.edu'), 'hokie@vt.edu');
    fireEvent.press(screen.getByText('Send code'));

    expect(await screen.findByText("We couldn't send the email right now. Try again in a minute.")).toBeTruthy();
    expect(screen.queryByText('Check your inbox')).toBeNull();
  });

  test('if a code was just sent, goes to the verify screen with the wait time', async () => {
    mockSendCode.mockResolvedValue({
      ok: false,
      error: 'Wait 20 seconds before requesting a new code.',
      retryAfter: 20,
    });
    render(<App />);
    await goToVerifyScreen();

    expect(screen.getByText('Send a new code in 20s')).toBeTruthy();
  });
});

describe('verify screen', () => {
  test('a badly formatted code shows an error and does not call the server', async () => {
    render(<App />);
    await goToVerifyScreen();

    enterCode('123');

    expect(screen.getByText('Enter the 6-digit code we sent to your email.')).toBeTruthy();
    expect(mockVerifyCode).not.toHaveBeenCalled();
  });

  test('a wrong code shows the server error and stays on the verify screen', async () => {
    mockVerifyCode.mockResolvedValue({ ok: false, error: WRONG_CODE });
    render(<App />);
    await goToVerifyScreen();

    enterCode('000000');

    expect(await screen.findByText(WRONG_CODE)).toBeTruthy();
    expect(mockVerifyCode).toHaveBeenCalledWith('hokie@vt.edu', '000000');
    expect(screen.getByText('Check your inbox')).toBeTruthy();
  });

  test('editing the code clears the error', async () => {
    mockVerifyCode.mockResolvedValue({ ok: false, error: WRONG_CODE });
    render(<App />);
    await goToVerifyScreen();
    enterCode('000000');
    await screen.findByText(WRONG_CODE);

    fireEvent.changeText(screen.getByPlaceholderText('123456'), '12');

    expect(screen.queryByText(WRONG_CODE)).toBeNull();
  });

  test('the correct code opens the marketplace', async () => {
    render(<App />);
    await goToVerifyScreen();

    enterCode('482913');

    expect(await screen.findByText('+ Sell an item')).toBeTruthy();
    expect(mockVerifyCode).toHaveBeenCalledWith('hokie@vt.edu', '482913');
  });

  test('shows "Checking…" while the code is being checked', async () => {
    let finish: (result: ApiResult) => void = () => {};
    mockVerifyCode.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<App />);
    await goToVerifyScreen();

    enterCode('482913');

    expect(await screen.findByText('Checking…')).toBeTruthy();
    fireEvent.press(screen.getByText('Checking…'));
    expect(mockVerifyCode).toHaveBeenCalledTimes(1);

    await act(async () => finish({ ok: true }));
    expect(await screen.findByText('+ Sell an item')).toBeTruthy();
  });

  test('"Use a different email" goes back to the login screen', async () => {
    render(<App />);
    await goToVerifyScreen();

    fireEvent.press(screen.getByText('← Use a different email'));

    expect(screen.getByText('Send code')).toBeTruthy();
  });
});

describe('sending a new code', () => {
  test('the resend link is locked for 30 seconds, then sends a new code', async () => {
    jest.useFakeTimers();
    render(<App />);
    await goToVerifyScreen();

    expect(screen.getByText('Send a new code in 30s')).toBeTruthy();
    fireEvent.press(screen.getByText('Send a new code in 30s'));
    expect(mockSendCode).toHaveBeenCalledTimes(1); // only the first send

    // Advance one second at a time so each countdown tick can run.
    for (let i = 0; i < 30; i++) {
      await act(async () => { jest.advanceTimersByTime(1000); });
    }
    fireEvent.press(screen.getByText("Didn't get it? Send a new code"));

    await waitFor(() => expect(mockSendCode).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('We sent a new code to hokie@vt.edu.')).toBeTruthy();
    expect(screen.getByText('Send a new code in 30s')).toBeTruthy();
  });

  test('a resend error is shown on the verify screen', async () => {
    jest.useFakeTimers();
    render(<App />);
    await goToVerifyScreen();
    for (let i = 0; i < 30; i++) {
      await act(async () => { jest.advanceTimersByTime(1000); });
    }

    mockSendCode.mockResolvedValue({ ok: false, error: "Can't reach Hokie Trade right now. Check your connection and try again." });
    fireEvent.press(screen.getByText("Didn't get it? Send a new code"));

    expect(await screen.findByText("Can't reach Hokie Trade right now. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByText('Check your inbox')).toBeTruthy();
  });
});