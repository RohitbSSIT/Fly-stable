import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { adminAccessApi, adminApi, ApiError, authApi, mentorshipApi, psychometricAdminApi, psychometricApi, rentalApi, request, session, studentNotificationApi, subscriptionApi } from './api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const header = (call: unknown[], name: string) => new Headers((call[1] as RequestInit).headers).get(name);
const authHeader = (call: unknown[]) => header(call, 'Authorization');

describe('api client', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    session.clear();
    session.clear('admin');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('quotes rental dates and quantity without sending amounts or payment fields', async () => {
    const body = { start_date: '2026-11-24', end_date: '2026-11-27', items: [{ product_id: 'product-1', quantity: 2 }] };
    fetchMock.mockResolvedValueOnce(json(200, { duration_days: 4, rental_amount: '800.00', security_deposit: '0.00', total_amount: '800.00', currency: 'INR' }));
    await expect(rentalApi.quote(body)).resolves.toMatchObject({ duration_days: 4, security_deposit: '0.00', total_amount: '800.00' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/rentals/quote');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual(body);
  });

  it('sends the applied directory and cohort filters to their authenticated admin endpoints', async () => {
    session.store({ access_token: 'admin-token', expires_in: 900 }, 'admin');
    fetchMock.mockResolvedValueOnce(json(200, [])).mockResolvedValueOnce(json(200, {}));
    await adminApi.students('FS-401', 20, 21, { rental_status: 'confirmed', assessment_activity: 'completed', assessment_type: 'physics', registered_from: '2026-11-01', sort_by: 'name', sort_order: 'asc' });
    await adminApi.overview({ start_date: '2026-11-01', end_date: '2026-11-07', granularity: 'week' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/admin/students?search=FS-401&limit=21&offset=20&rental_status=confirmed&assessment_activity=completed&assessment_type=physics&registered_from=2026-11-01&sort_by=name&sort_order=asc',
      '/api/admin/overview?start_date=2026-11-01&end_date=2026-11-07&granularity=week',
    ]);
    expect(fetchMock.mock.calls.map(authHeader)).toEqual(['Bearer admin-token', 'Bearer admin-token']);
  });

  it('sends the access token, the session cookie and the CSRF header', async () => {
    session.store({ access_token: 'access-1', refresh_token: null, expires_in: 1800 });
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));

    await expect(request('/api/auth/me')).resolves.toEqual({ ok: true });
    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer access-1');
    expect(header(fetchMock.mock.calls[0], 'X-Requested-With')).toBe('fly-stable');
    expect((fetchMock.mock.calls[0][1] as RequestInit).credentials).toBe('include');
  });

  it('sends the ticket as Idempotency-Key on booking, rental and checkout requests only', async () => {
    session.store({ access_token: 'access-1', refresh_token: null, expires_in: 1800 });
    fetchMock.mockImplementation(async () => json(201, { id: 'created' }));
    await mentorshipApi.book({ purpose_id: 'p1', session_date: '2026-12-01', start_time: '10:00:00', duration_minutes: 60 }, 'ticket-1');
    await rentalApi.createOrder({ start_date: '2026-12-01', end_date: '2026-12-02', shipping_address: '12 Runway Road', items: [] }, 'ticket-2');
    await subscriptionApi.checkout('pro', 'ticket-3');
    await subscriptionApi.checkout('pro');
    expect(fetchMock.mock.calls.map((call) => [String(call[0]).replace(/^.*\/api/, '/api'), header(call, 'Idempotency-Key')])).toEqual([
      ['/api/mentorship/bookings', 'ticket-1'],
      ['/api/rentals/orders', 'ticket-2'],
      ['/api/subscriptions/checkout', 'ticket-3'],
      ['/api/subscriptions/checkout', null],
    ]);
  });

  it('uses the admin login and refresh endpoints without replacing the student session', async () => {
    session.store({ access_token: 'student-token', expires_in: 1800 });
    const loggedIn = { access_token: 'admin-token', expires_in: 1800 };
    fetchMock
      .mockResolvedValueOnce(json(200, loggedIn))
      .mockResolvedValueOnce(json(401, { detail: 'Expired' }))
      .mockResolvedValueOnce(json(200, { access_token: 'new-admin-token', expires_in: 1800 }))
      .mockResolvedValueOnce(json(200, { name: 'Ada', email: 'ada@example.com', role: 'super_admin', user_id: 'u1' }))
      .mockResolvedValueOnce(json(200, { id: 'u2' }));
    session.store(await authApi.login('ada@example.com', 'password', 'admin'), 'admin');

    await expect(authApi.me('admin')).resolves.toMatchObject({ id: 'u1', role: 'super_admin' });
    await authApi.me();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/api/admin/login', '/api/admin/me', '/api/admin/refresh', '/api/admin/me', '/api/auth/me',
    ]);
    expect(authHeader(fetchMock.mock.calls[3])).toBe('Bearer new-admin-token');
    expect(authHeader(fetchMock.mock.calls[4])).toBe('Bearer student-token');
  });

  it('uses the student scope for every student inbox operation', async () => {
    session.store({ access_token: 'student-token', expires_in: 1800 }, 'student');
    session.store({ access_token: 'admin-token', expires_in: 1800 }, 'admin');
    const item = {
      id: 'notification-1', event_type: 'MENTORSHIP_CONFIRMED', title: 'Mentorship confirmed',
      message: 'Your mentorship session has been confirmed.', entity_type: 'mentorship_booking', entity_id: 'booking-1',
      student_id: 'student-1', metadata: { booking_status: 'confirmed' },
      created_at: '2026-11-20T10:00:00Z', read_at: null, is_read: false,
    };
    fetchMock
      .mockResolvedValueOnce(json(200, [item]))
      .mockResolvedValueOnce(json(200, { unread_count: 1 }))
      .mockResolvedValueOnce(json(200, item))
      .mockResolvedValueOnce(json(200, { ...item, read_at: item.created_at, is_read: true }))
      .mockResolvedValueOnce(json(200, { marked_read: 0 }));
    await expect(studentNotificationApi.notifications({ limit: 25, offset: 25 })).resolves.toEqual([item]);
    await expect(studentNotificationApi.unreadCount()).resolves.toEqual({ unread_count: 1 });
    await expect(studentNotificationApi.notification(item.id)).resolves.toEqual(item);
    await expect(studentNotificationApi.markNotificationRead(item.id)).resolves.toMatchObject({ is_read: true });
    await expect(studentNotificationApi.markAllNotificationsRead()).resolves.toEqual({ marked_read: 0 });
    expect(fetchMock.mock.calls.map(([path, init]) => [path, init.method])).toEqual([
      ['/api/student/notifications?limit=25&offset=25', 'GET'],
      ['/api/student/notifications/unread-count', 'GET'],
      ['/api/student/notifications/notification-1', 'GET'],
      ['/api/student/notifications/notification-1/read', 'PATCH'],
      ['/api/student/notifications/read-all', 'PATCH'],
    ]);
    expect(fetchMock.mock.calls.map(authHeader)).toEqual(Array(5).fill('Bearer student-token'));
  });

  it('submits admin requests publicly and uses the protected history and review endpoints', async () => {
    const applicant = { name: 'Applicant', email: 'applicant@example.com', phone: '9876543210', password: 'AdminPassword!', password_confirmation: 'AdminPassword!' };
    const row = { ...applicant, password: undefined, password_confirmation: undefined, id: 'request-id', submitted_at: '2026-11-19T10:00:00Z' };
    session.store({ access_token: 'admin-token', expires_in: 1800 }, 'admin');
    fetchMock
      .mockResolvedValueOnce(json(201, { ...row, status: 'Pending' }))
      .mockResolvedValueOnce(json(200, [{ ...row, status: 'Approved' }]))
      .mockResolvedValueOnce(json(200, { ...row, status: 'Approved' }));

    await expect(adminAccessApi.request({
      ...applicant, phone: '9876543210', password: 'AdminPassword123!', password_confirmation: 'AdminPassword123!',
    })).resolves.toMatchObject({ status: 'pending' });
    await expect(adminAccessApi.list('history')).resolves.toMatchObject({ items: [{ status: 'approved' }] });
    await expect(adminAccessApi.review(row.id, 'approved')).resolves.toMatchObject({ status: 'approved' });
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/api/admin/signup', '/api/admin/access-requests/history', '/api/admin/access-requests/request-id/review',
    ]);
    expect(authHeader(fetchMock.mock.calls[0])).toBeNull();
    expect(authHeader(fetchMock.mock.calls[2])).toBe('Bearer admin-token');
    expect(JSON.parse((fetchMock.mock.calls[2][1] as RequestInit).body as string)).toEqual({ decision: 'Approved' });
  });

  it('uses the admin notification and applicant email-verification endpoints', async () => {
    const requestRow = {
      id: 'request-id', name: 'Applicant', email: 'applicant@example.com', phone: '9876543210',
      submitted_at: '2026-11-19T10:00:00Z', status: 'Pending', reviewer_id: null,
      reviewed_at: null, admin_account_id: null, email_verified_at: null,
    };
    const notification = {
      id: 'notification-id', request_id: requestRow.id, created_at: requestRow.submitted_at, read_at: null, is_read: false,
      title: 'New admin access request', message: 'An administrator requested access.',
      event_type: 'ADMIN_ACCESS_REQUEST_CREATED', entity_type: 'admin_access_request', entity_id: requestRow.id,
      student_id: null, metadata: {},
    };
    const rental = {
      ...notification, id: 'rental-notification', request_id: null, request: null, entity_type: 'rental_order',
      event_type: 'RENTAL_REQUEST_CREATED', entity_id: 'rental-id', metadata: { rental_status: 'pending' },
    };
    session.store({ access_token: 'admin-token', expires_in: 1800 }, 'admin');
    fetchMock
      .mockResolvedValueOnce(json(200, [{ ...notification, request: requestRow }, rental]))
      .mockResolvedValueOnce(json(200, { unread_count: 1 }))
      .mockResolvedValueOnce(json(200, { ...notification, read_at: '2026-11-19T10:05:00Z' }))
      .mockResolvedValueOnce(json(200, { marked_read: 1 }))
      .mockResolvedValueOnce(json(200, rental))
      .mockResolvedValueOnce(json(202, { message: 'Sent' }))
      .mockResolvedValueOnce(json(200, { message: 'Verified' }));

    await expect(adminAccessApi.notifications({ limit: 20, offset: 20 })).resolves.toMatchObject([
      { request: { status: 'pending' } }, { request: null, metadata: { rental_status: 'pending' } },
    ]);
    await expect(adminAccessApi.unreadCount()).resolves.toEqual({ unread_count: 1 });
    await adminAccessApi.markNotificationRead(notification.id);
    await expect(adminAccessApi.markAllNotificationsRead()).resolves.toEqual({ marked_read: 1 });
    await expect(adminAccessApi.notification(rental.id)).resolves.toMatchObject({ id: rental.id, request: null });
    await adminAccessApi.resendVerification(requestRow.email);
    await adminAccessApi.verifyEmail(requestRow.email, 'AdminPassword!', '123456');

    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/api/admin/notifications?limit=20&offset=20',
      '/api/admin/notifications/unread-count',
      '/api/admin/notifications/notification-id/read',
      '/api/admin/notifications/read-all',
      '/api/admin/notifications/rental-notification',
      '/api/admin/signup/resend',
      '/api/admin/signup/verify',
    ]);
    expect((fetchMock.mock.calls[2][1] as RequestInit).method).toBe('PATCH');
    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer admin-token');
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe('PATCH');
    expect(authHeader(fetchMock.mock.calls[4])).toBe('Bearer admin-token');
    expect(authHeader(fetchMock.mock.calls[5])).toBeNull();
    expect(JSON.parse((fetchMock.mock.calls[6][1] as RequestInit).body as string)).toEqual({
      email: requestRow.email, password: 'AdminPassword!', code: '123456',
    });
  });

  it('never keeps a refresh token in storage', () => {
    session.store({ access_token: 'access-1', refresh_token: 'should-not-be-stored', expires_in: 1800 });
    expect(JSON.stringify({ ...localStorage })).not.toContain('should-not-be-stored');
    expect(session.hasStoredSession()).toBe(true);
  });

  it('refreshes once on 401 through the cookie and retries', async () => {
    session.store({ access_token: 'expired', refresh_token: null, expires_in: 1800 });
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: 'Could not validate credentials.' }))
      .mockResolvedValueOnce(json(200, { access_token: 'access-2', refresh_token: null, expires_in: 1800 }))
      .mockResolvedValueOnce(json(200, { id: 'u1' }));

    await expect(request('/api/auth/me')).resolves.toEqual({ id: 'u1' });
    const [refreshUrl, refreshInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(refreshUrl).toBe('/api/auth/refresh');
    expect(refreshInit.body).toBeUndefined();
    expect(refreshInit.credentials).toBe('include');
    expect(header(fetchMock.mock.calls[1], 'X-Requested-With')).toBe('fly-stable');
    expect(authHeader(fetchMock.mock.calls[2])).toBe('Bearer access-2');
  });

  it('makes no refresh call without a session', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { detail: 'Not authenticated' }));
    await expect(request('/api/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('clears the session when the refresh token is rejected', async () => {
    session.store({ access_token: 'expired', refresh_token: null, expires_in: 1800 });
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: 'Could not validate credentials.' }))
      .mockResolvedValueOnce(json(401, { detail: 'The refresh token is invalid or expired.' }));

    await expect(request('/api/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(session.hasStoredSession()).toBe(false);
  });

  it('shows FastAPI validation messages but hides server errors', async () => {
    fetchMock.mockResolvedValueOnce(json(422, { detail: [{ msg: 'Value error, Passwords do not match.' }] }));
    await expect(request('/api/auth/signup', { method: 'POST', auth: false, body: {} })).rejects.toThrow('Passwords do not match.');

    fetchMock.mockResolvedValueOnce(json(500, { detail: 'psycopg error at line 3' }));
    await expect(request('/api/plans', { auth: false })).rejects.toThrow('Something went wrong on our side. Please try again.');

    const failed = json(500, { detail: 'Something went wrong. Please try again.' });
    failed.headers.set('X-Request-ID', '0123456789abcdef0123456789abcdef');
    fetchMock.mockResolvedValueOnce(failed);
    await expect(request('/api/plans', { auth: false })).rejects.toThrow(/\nReference: 0123456789ab$/);

    fetchMock.mockResolvedValueOnce(json(503, { detail: 'Razorpay credentials are not configured.' }));
    await expect(request('/api/payments/create-order', { method: 'POST', body: {} })).rejects.toThrow(
      'Razorpay credentials are not configured.'
    );
  });

  it('reports an unreachable server as a friendly ApiError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const error = await request<unknown>('/api/plans', { auth: false }).then(
      () => null,
      (err: unknown) => err
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toMatch(/Cannot reach the Fly Stable server/);
  });

  it('updates psychometric assessments with PATCH when publishing', async () => {
    const body = {
      title: 'Physics & Mathematics',
      assessment_type: 'physics_math' as const,
      description: '',
      duration_minutes: 30,
      is_published: true,
    };
    fetchMock.mockResolvedValueOnce(json(200, { id: 'assessment-1', ...body, question_count: 1 }));

    await psychometricAdminApi.updateAssessment('assessment-1', body);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/psychometric/assessments/assessment-1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({
      title: body.title,
      description: body.description,
      duration_minutes: body.duration_minutes,
      is_published: body.is_published,
    });
  });

  it('creates psychometric assessments as unpublished drafts', async () => {
    fetchMock.mockResolvedValueOnce(
      json(201, {
        id: 'assessment-1',
        title: 'Flight Aptitude',
        assessment_type: 'physics',
        description: 'Aptitude test.',
        duration_minutes: 30,
        is_published: false,
      })
    );

    await psychometricAdminApi.createAssessment({
      title: 'Flight Aptitude',
      assessment_type: 'physics',
      description: 'Aptitude test.',
      duration_minutes: 30,
      is_published: false,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/psychometric/assessments');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      title: 'Flight Aptitude',
      assessment_type: 'physics',
      description: 'Aptitude test.',
      duration_minutes: 30,
      is_published: false,
    });
  });

  it('treats assessments returned by the published-only endpoint as available', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, [
        {
          id: 'assessment-1',
          title: 'Flight Aptitude',
          assessment_type: 'physics_math',
          description: null,
          duration_minutes: 30,
          is_published: true,
        },
      ])
    );

    await expect(psychometricApi.assessments()).resolves.toEqual([
      {
        id: 'assessment-1',
        title: 'Flight Aptitude',
        assessment_type: 'physics_math',
        description: '',
        instructions: null,
        duration_minutes: 30,
        question_count: undefined,
        is_available: true,
      },
    ]);
  });

  it('maps backend attempt questions and option keys for the student MCQ', async () => {
    fetchMock.mockResolvedValueOnce(
      json(201, {
        id: 'attempt-1',
        assessment_id: 'assessment-1',
        assessment_title: 'Flight Aptitude',
        assessment_type: 'physics_math',
        duration_minutes: 30,
        status: 'in_progress',
        started_at: '2026-01-01T10:00:00Z',
        questions: [
          {
            id: 'question-1',
            prompt: 'What is lift?',
            category: 'Physics',
            question_order: 0,
            selected_option_key: null,
            options: [
              { key: 'A', text: 'Aerodynamic force', is_correct: false },
              { key: 'B', text: 'Drag', is_correct: false },
            ],
          },
        ],
      })
    );

    const attempt = await psychometricApi.start('assessment-1');
    expect(attempt.expires_at).toBe('2026-01-01T10:30:00.000Z');
    expect(attempt.questions[0]).toMatchObject({
      question_id: 'question-1',
      question_text: 'What is lift?',
      options: [
        { id: 'A', label: 'A', option_text: 'Aerodynamic force' },
        { id: 'B', label: 'B', option_text: 'Drag' },
      ],
      selected_option_id: null,
    });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      assessment_id: 'assessment-1',
    });
  });

  it('saves option keys before submitting the student attempt', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, []))
      .mockResolvedValueOnce(json(200, { id: 'result-1' }));

    await expect(
      psychometricApi.submit('attempt-1', [
        { question_id: 'question-1', selected_option_id: 'B', response_value: null },
      ])
    ).resolves.toEqual({ result_id: 'result-1' });
    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      ['/api/psychometric/attempts/attempt-1/answers', 'PUT'],
      ['/api/psychometric/attempts/attempt-1/submit', 'POST'],
    ]);
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual([
      { question_id: 'question-1', selected_option_key: 'B' },
    ]);
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBeUndefined();
  });

  it('loads the submitted assessment result and maps its backend score report', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(200, {
          id: 'result-1',
          attempt_id: 'attempt-1',
          status: 'completed',
          score: '3.00',
          max_score: '4.00',
          report: { correct_answers: 3, total_questions: 4, score_type: 'raw' },
          created_at: '2026-01-01T10:30:00Z',
          updated_at: '2026-01-01T10:30:00Z',
        })
      )
      .mockResolvedValueOnce(
        json(200, {
          id: 'attempt-1',
          assessment_id: 'assessment-1',
          assessment_title: 'Flight Aptitude',
          assessment_type: 'physics_math',
          duration_minutes: 30,
          status: 'submitted',
          started_at: '2026-01-01T10:00:00Z',
          submitted_at: '2026-01-01T10:30:00Z',
          questions: [],
        })
      );

    await expect(psychometricApi.result('result-1')).resolves.toMatchObject({
      id: 'result-1',
      attempt_id: 'attempt-1',
      status: 'completed',
      assessment_title: 'Flight Aptitude',
      assessment_type: 'physics_math',
      completed_at: '2026-01-01T10:30:00Z',
      score: 3,
      max_score: 4,
      percentage: 75,
      summary: 'You answered 3 of 4 questions correctly.',
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/psychometric/results/result-1',
      '/api/psychometric/attempts/attempt-1',
    ]);
  });

  it.each([
    [{ score_type: 'raw', correct_answers: 2, total_questions: 4 }, null, []],
    [{ summary: 'Structured approach', category_scores: [{ name: 'Planning', score: 84 }] }, 'Structured approach', [{ name: 'Planning', score: 84, interpretation: null }]],
  ])('maps personality reports without presenting an academic percentage', async (report, summary, categories) => {
    fetchMock.mockResolvedValueOnce(json(200, { id: 'r1', attempt_id: 'a1', status: 'completed', score: '2', max_score: '4', report }))
      .mockResolvedValueOnce(json(200, { id: 'a1', assessment_title: 'Personality', assessment_type: 'personality', duration_minutes: 30, started_at: '2026-01-01T10:00:00Z', questions: [] }));
    await expect(psychometricApi.result('r1')).resolves.toMatchObject({ score: null, percentage: null, summary, category_scores: categories });
  });

  it('uses the admin session for the student-specific read-only assessment endpoint', async () => {
    session.store({ access_token: 'admin-token', expires_in: 900 }, 'admin');
    session.store({ access_token: 'student-token', expires_in: 900 }, 'student');
    fetchMock.mockResolvedValueOnce(json(200, []));
    await expect(adminApi.studentAssessmentAttempts('FS 123')).resolves.toEqual([]);
    const call = fetchMock.mock.calls[0];
    expect(call[0]).toBe('/api/admin/students/FS%20123/psychometric-tests');
    expect((call[1] as RequestInit).method).toBe('GET');
    expect(authHeader(call)).toBe('Bearer admin-token');
  });

  it('puts edited assessment questions with their existing option keys', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: 'q1' }));
    const options = [{ key: 'profile-a', text: 'Plan ahead', is_correct: false }, { key: 'profile-b', text: 'Adapt immediately', is_correct: false }];
    await psychometricAdminApi.updateQuestion('assessment-1', 'q1', { prompt: 'How do you respond?', category: '', options });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/admin/psychometric/assessments/assessment-1/questions/q1');
    expect((init as RequestInit).method).toBe('PUT');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ prompt: 'How do you respond?', category: null, options });
  });

  it('loads backend assessment types, configured question counts, and filtered history summaries', async () => {
    fetchMock.mockResolvedValueOnce(json(200, ['physics', 'mathematics', 'personality']))
      .mockResolvedValueOnce(json(200, [{ id: 'math-1', title: 'Functions', assessment_type: 'mathematics', duration_minutes: 20, total_questions: 12, is_published: true }]))
      .mockResolvedValueOnce(json(200, [{ attempt: { id: 'a1', assessment_id: 'math-1', assessment_type: 'mathematics', assessment_title: 'Functions', status: 'submitted' }, result: { id: 'r1', score: '3', max_score: '7', percentage: '42.86' } }]));
    await expect(psychometricApi.assessmentTypes()).resolves.toEqual(['physics', 'mathematics', 'personality']);
    await expect(psychometricApi.assessments('mathematics')).resolves.toMatchObject([{ id: 'math-1', question_count: 12, is_available: true }]);
    await expect(psychometricApi.history(26, 'mathematics', 25)).resolves.toMatchObject([{ assessment_type: 'mathematics', assessment_title: 'Functions', percentage: 42.86 }]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/psychometric/assessment-types',
      '/api/psychometric/assessments?assessment_type=mathematics',
      '/api/psychometric/history?limit=26&assessment_type=mathematics&offset=25',
    ]);
  });

  it('patches local Personality rules without sending academic scoring fields', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: 'p1' }));
    const rules = { option_scores: { q1: { A: { Adaptability: 2 }, B: {} } }, overall_weights: { Adaptability: 1 } };
    await psychometricAdminApi.setScoringRules('p1', rules);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/admin/psychometric/assessments/p1');
    expect((init as RequestInit).method).toBe('PATCH');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ scoring_rules: rules });
  });

  it('maps backend assessment history to the dashboard and history page shape', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(200, [
          {
            attempt: {
              id: 'attempt-1',
              assessment_id: 'assessment-1',
              status: 'submitted',
              started_at: '2026-01-01T10:00:00Z',
              submitted_at: '2026-01-01T10:30:00Z',
            },
            result: {
              id: 'result-1',
              attempt_id: 'attempt-1',
              status: 'completed',
              score: '3.00',
              max_score: '4.00',
              report: {},
              created_at: '2026-01-01T10:30:00Z',
              updated_at: '2026-01-01T10:30:00Z',
            },
          },
        ])
      )
      .mockResolvedValueOnce(
        json(200, {
          id: 'attempt-1',
          assessment_id: 'assessment-1',
          assessment_title: 'Flight Aptitude',
          assessment_type: 'physics_math',
          duration_minutes: 30,
          status: 'submitted',
          started_at: '2026-01-01T10:00:00Z',
          submitted_at: '2026-01-01T10:30:00Z',
          questions: [],
        })
      );

    await expect(psychometricApi.history(5)).resolves.toEqual([
      {
        attempt_id: 'attempt-1',
        assessment_title: 'Flight Aptitude',
        assessment_type: 'physics_math',
        status: 'submitted',
        started_at: '2026-01-01T10:00:00Z',
        submitted_at: '2026-01-01T10:30:00Z',
        result_id: 'result-1',
        percentage: 75,
      },
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/psychometric/history?limit=5');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/psychometric/attempts/attempt-1');
  });

  it('sends backend question fields and maps the returned correct option', async () => {
    fetchMock.mockResolvedValueOnce(
      json(201, {
        id: 'question-1',
        prompt: 'What is lift?',
        category: 'Physics',
        correct_option_key: 'A',
        question_order: 0,
        options: [
          { key: 'A', text: 'Aerodynamic force', is_correct: false },
          { key: 'B', text: 'Drag', is_correct: false },
        ],
      })
    );

    const saved = await psychometricAdminApi.createQuestion('assessment-1', 'physics_math', {
      prompt: 'What is lift?',
      category: 'Physics',
      options: [
        { text: 'Aerodynamic force', is_correct: true },
        { text: 'Drag', is_correct: false },
      ],
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/psychometric/assessments/assessment-1/questions');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      prompt: 'What is lift?',
      category: 'Physics',
      options: [
        { text: 'Aerodynamic force', is_correct: true },
        { text: 'Drag', is_correct: false },
      ],
    });
    expect(saved.options.map((option) => option.is_correct)).toEqual([true, false]);
  });

  it('uses the psychometric admin delete endpoints for drafts and questions', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await psychometricAdminApi.deleteAssessment('assessment-1');
    await psychometricAdminApi.deleteQuestion('assessment-1', 'question-1');

    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      ['/api/admin/psychometric/assessments/assessment-1', 'DELETE'],
      ['/api/admin/psychometric/assessments/assessment-1/questions/question-1', 'DELETE'],
    ]);
  });
});
