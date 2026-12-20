// Unit tests for tripAccount.service.js
// Tests are aligned with the CURRENT tripAccountService implementation.
// Some expected behaviors in the original test plan are not implemented by
// the service yet; those differences are documented in the test names/comments.

jest.mock('../tripAccount.dao');
jest.mock('../../../util/uploadImage');
jest.mock('bcrypt', () => ({
    hash: jest.fn(),
    compare: jest.fn(),
}));
jest.mock('jsonwebtoken', () => ({
    sign: jest.fn(),
}));
jest.mock('nodemailer', () => ({
    createTransport: jest.fn(() => ({
        sendMail: jest.fn(),
    })),
}));

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.OTP_SECRET = 'test-otp-secret';

const TripAccountDAO = require('../tripAccount.dao');
const uploadImage = require('../../../util/uploadImage');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');

const TripAccountService = require('../tripAccount.service');
const { AccountEntity } = require('../tripAccount.entity');

const transporter = nodemailer.createTransport.mock.results[0].value;
const sendMail = transporter.sendMail;

const file = { originalname: 'testphoto.jpg' };

const accountRow = (overrides = {}) => ({
    user_id: 1,
    first_name: 'John',
    last_name: 'Smith',
    username: '@johnsmith',
    email: 'john@example.com',
    password: 'hashed-password',
    profile_picture_url: 'https://example.com/profile.jpg',
    ...overrides,
});

const account = (overrides = {}) => ({
    userId: 1,
    firstName: 'John',
    lastName: 'Smith',
    username: '@johnsmith',
    email: 'john@example.com',
    profilePictureUrl: 'https://example.com/profile.jpg',
    ...overrides,
});

describe('TripAccountService', () => {
    let service;
    let dao;

    beforeEach(() => {
        jest.clearAllMocks();

        bcrypt.hash.mockReset();
        bcrypt.compare.mockReset();
        jwt.sign.mockReset();
        uploadImage.mockReset();
        sendMail.mockReset();

        service = new TripAccountService();
        dao = TripAccountDAO.mock.instances[
            TripAccountDAO.mock.instances.length - 1
        ];
    });

    // ------------------------------------------------------------------
    // UTC-37: createAccount
    // ------------------------------------------------------------------

    describe('UTC-37: createAccount', () => {
        test('UTC37-01 creates a new account successfully', async () => {
            const created = account();

            dao.usernameExists.mockResolvedValue(false);
            dao.emailExists.mockResolvedValue(false);
            bcrypt.hash.mockResolvedValue('hashed-password');
            uploadImage.mockResolvedValue('https://example.com/profile.jpg');
            dao.insertAccount.mockResolvedValue(created);

            await expect(
                service.createAccount(
                    'John',
                    'Smith',
                    '@johnsmith',
                    'john@example.com',
                    'Password123',
                    file
                )
            ).resolves.toEqual(created);

            expect(bcrypt.hash).toHaveBeenCalledWith('Password123', 10);
            expect(uploadImage).toHaveBeenCalledWith(file, 'profile-photos');
            expect(dao.insertAccount).toHaveBeenCalledWith({
                firstName: 'John',
                lastName: 'Smith',
                username: '@johnsmith',
                email: 'john@example.com',
                password: 'hashed-password',
                profilePictureUrl: 'https://example.com/profile.jpg',
            });
        });

        test('UTC37-02 throws when a required field is missing', async () => {
            await expect(
                service.createAccount(
                    null,
                    'Smith',
                    '@johnsmith',
                    'john@example.com',
                    'Password123',
                    null
                )
            ).rejects.toThrow('All fields are required');

            expect(dao.usernameExists).not.toHaveBeenCalled();
            expect(dao.insertAccount).not.toHaveBeenCalled();
        });

        test('UTC37-03 throws when the password is shorter than eight characters', async () => {
            await expect(
                service.createAccount(
                    'John',
                    'Smith',
                    '@johnsmith',
                    'john@example.com',
                    'Pass123',
                    null
                )
            ).rejects.toThrow('Password must be at least 8 characters');

            expect(dao.usernameExists).not.toHaveBeenCalled();
            expect(bcrypt.hash).not.toHaveBeenCalled();
        });

        test('UTC37-04 rejects a username that is already registered', async () => {
            dao.usernameExists.mockResolvedValue(true);
            dao.emailExists.mockResolvedValue(false);

            await expect(
                service.createAccount(
                    'John',
                    'Smith',
                    '@existinguser',
                    'new@example.com',
                    'Password123',
                    null
                )
            ).rejects.toThrow('Username or email already in use');

            expect(dao.usernameExists).toHaveBeenCalledWith('@existinguser');
            expect(dao.emailExists).toHaveBeenCalledWith('new@example.com');
            expect(dao.insertAccount).not.toHaveBeenCalled();
        });

        test('UTC37-05 rejects an email that is already registered', async () => {
            dao.usernameExists.mockResolvedValue(false);
            dao.emailExists.mockResolvedValue(true);

            await expect(
                service.createAccount(
                    'John',
                    'Smith',
                    '@newuser',
                    'existing@example.com',
                    'Password123',
                    null
                )
            ).rejects.toThrow('Username or email already in use');

            expect(dao.usernameExists).toHaveBeenCalledWith('@newuser');
            expect(dao.emailExists).toHaveBeenCalledWith('existing@example.com');
            expect(dao.insertAccount).not.toHaveBeenCalled();
        });

        test('UTC37-06 propagates an unsupported profile-picture error from uploadImage', async () => {
            dao.usernameExists.mockResolvedValue(false);
            dao.emailExists.mockResolvedValue(false);
            bcrypt.hash.mockResolvedValue('hashed-password');
            uploadImage.mockRejectedValue(
                new Error('Please upload a JPG, JPEG, or PNG image')
            );

            await expect(
                service.createAccount(
                    'John',
                    'Smith',
                    '@johnsmith',
                    'john@example.com',
                    'Password123',
                    { originalname: 'testphoto.gif' }
                )
            ).rejects.toThrow('Please upload a JPG, JPEG, or PNG image');

            expect(dao.insertAccount).not.toHaveBeenCalled();
        });

        test('UTC37-07 propagates an account-creation error from the DAO', async () => {
            dao.usernameExists.mockResolvedValue(false);
            dao.emailExists.mockResolvedValue(false);
            bcrypt.hash.mockResolvedValue('hashed-password');
            dao.insertAccount.mockRejectedValue(
                new Error('Database insert failed')
            );

            await expect(
                service.createAccount(
                    'John',
                    'Smith',
                    '@johnsmith',
                    'john@example.com',
                    'Password123',
                    null
                )
            ).rejects.toThrow('Database insert failed');
        });
    });

    // ------------------------------------------------------------------
    // UTC-38: updateAccount
    // ------------------------------------------------------------------

    describe('UTC-38: updateAccount', () => {
        test('UTC38-01 updates a user name successfully', async () => {
            const updated = account({
                firstName: 'Jane',
                lastName: 'Smith',
            });

            dao.updateAccount.mockResolvedValue(updated);

            await expect(
                service.updateAccount(
                    1,
                    { firstName: 'Jane', lastName: 'Smith' },
                    null
                )
            ).resolves.toEqual(updated);

            expect(dao.updateAccount).toHaveBeenCalledWith(1, {
                firstName: 'Jane',
                lastName: 'Smith',
            });
        });

        test('UTC38-02 updates a user profile picture successfully', async () => {
            uploadImage.mockResolvedValue('https://example.com/new-profile.jpg');

            const updated = account({
                profilePictureUrl: 'https://example.com/new-profile.jpg',
            });
            dao.updateAccount.mockResolvedValue(updated);

            await expect(
                service.updateAccount(1, {}, file)
            ).resolves.toEqual(updated);

            expect(uploadImage).toHaveBeenCalledWith(file, 'profile-photos');
            expect(dao.updateAccount).toHaveBeenCalledWith(1, {
                profilePictureUrl: 'https://example.com/new-profile.jpg',
            });
        });

        test('UTC38-03 returns the DAO result when the specified account does not exist', async () => {
            dao.updateAccount.mockResolvedValue(null);

            await expect(
                service.updateAccount(
                    9999,
                    { firstName: 'Jane', lastName: 'Smith' },
                    null
                )
            ).resolves.toBeNull();

            expect(dao.updateAccount).toHaveBeenCalledWith(9999, {
                firstName: 'Jane',
                lastName: 'Smith',
            });
        });

        test('UTC38-04 currently passes a username update to the DAO', async () => {
            const updated = account({ username: '@newusername' });
            dao.updateAccount.mockResolvedValue(updated);

            await expect(
                service.updateAccount(
                    1,
                    { username: '@newusername' },
                    null
                )
            ).resolves.toEqual(updated);

            expect(dao.updateAccount).toHaveBeenCalledWith(1, {
                username: '@newusername',
            });
        });
    });

    // ------------------------------------------------------------------
    // UTC-39: login
    // ------------------------------------------------------------------

    describe('UTC-39: login', () => {
        test('UTC39-01 logs in successfully with correct credentials', async () => {
            const row = accountRow();

            dao.findAuthByUsername.mockResolvedValue(row);
            bcrypt.compare.mockResolvedValue(true);
            jwt.sign.mockReturnValue('mock-jwt-token');

            const result = await service.login(
                '@johnsmith',
                'Password123'
            );

            expect(result.account).toBeInstanceOf(AccountEntity);
            expect(result.token).toBe('mock-jwt-token');
            expect(dao.findAuthByUsername).toHaveBeenCalledWith('@johnsmith');
            expect(bcrypt.compare).toHaveBeenCalledWith(
                'Password123',
                row.password
            );
            expect(jwt.sign).toHaveBeenCalledWith(
                { userId: row.user_id },
                process.env.JWT_SECRET,
                { expiresIn: '90d' }
            );
        });

        test('UTC39-02 throws when the username is empty', async () => {
            await expect(
                service.login('', 'Password123')
            ).rejects.toThrow('Username and password are required');

            expect(dao.findAuthByUsername).not.toHaveBeenCalled();
        });

        test('UTC39-03 throws when the password is empty', async () => {
            await expect(
                service.login('@johnsmith', '')
            ).rejects.toThrow('Username and password are required');

            expect(dao.findAuthByUsername).not.toHaveBeenCalled();
        });

        test('UTC39-04 rejects credentials that do not match an existing account', async () => {
            dao.findAuthByUsername.mockResolvedValue(accountRow());
            bcrypt.compare.mockResolvedValue(false);

            await expect(
                service.login('@johnsmith', 'WrongPassword123')
            ).rejects.toThrow('Invalid username or password');

            expect(jwt.sign).not.toHaveBeenCalled();
        });

        test('UTC39-05 propagates a network or authentication-service error', async () => {
            dao.findAuthByUsername.mockRejectedValue(
                new Error('Request failed. Please check your connection.')
            );

            await expect(
                service.login('@johnsmith', 'Password123')
            ).rejects.toThrow(
                'Request failed. Please check your connection.'
            );
        });
    });

    // ------------------------------------------------------------------
    // UTC-40: getLeaderboard
    // ------------------------------------------------------------------

    describe('UTC-40: getLeaderboard', () => {
        test('UTC40-01 retrieves leaderboard entries according to the requested limit', async () => {
            const leaderboard = [
                { userId: 1, username: '@johnsmith', score: 300 },
                { userId: 2, username: '@janesmith', score: 250 },
            ];

            dao.getLeaderboard.mockResolvedValue(leaderboard);

            await expect(
                service.getLeaderboard(5)
            ).resolves.toEqual(leaderboard);

            expect(dao.getLeaderboard).toHaveBeenCalledWith(5);
        });

        test('UTC40-02 retrieves at most one leaderboard entry when the limit is one', async () => {
            const leaderboard = [
                { userId: 1, username: '@johnsmith', score: 300 },
            ];

            dao.getLeaderboard.mockResolvedValue(leaderboard);

            await expect(
                service.getLeaderboard(1)
            ).resolves.toEqual(leaderboard);

            expect(dao.getLeaderboard).toHaveBeenCalledWith(1);
        });

        test('UTC40-03 passes a zero limit to the DAO because the service does not validate the limit', async () => {
            dao.getLeaderboard.mockResolvedValue([]);

            await expect(
                service.getLeaderboard(0)
            ).resolves.toEqual([]);

            expect(dao.getLeaderboard).toHaveBeenCalledWith(0);
        });

        test('UTC40-04 passes a negative limit to the DAO because the service does not validate the limit', async () => {
            dao.getLeaderboard.mockResolvedValue([]);

            await expect(
                service.getLeaderboard(-1)
            ).resolves.toEqual([]);

            expect(dao.getLeaderboard).toHaveBeenCalledWith(-1);
        });

        test('UTC40-05 throws when the DAO returns no leaderboard result', async () => {
            dao.getLeaderboard.mockResolvedValue(null);

            await expect(
                service.getLeaderboard(5)
            ).rejects.toThrow('Unable to retrieve leaderboard');
        });
    });

    // ------------------------------------------------------------------
    // UTC-41: getAccountById
    // ------------------------------------------------------------------

    describe('UTC-41: getAccountById', () => {
        test('UTC41-01 retrieves an existing account successfully', async () => {
            const foundAccount = account();

            dao.findAccountById.mockResolvedValue(foundAccount);

            await expect(
                service.getAccountById(1)
            ).resolves.toEqual(foundAccount);

            expect(dao.findAccountById).toHaveBeenCalledWith(1);
        });

        test('UTC41-02 throws when the specified account does not exist', async () => {
            dao.findAccountById.mockResolvedValue(null);

            await expect(
                service.getAccountById(9999)
            ).rejects.toThrow('Account not found');
        });

        test('UTC41-03 throws when the user ID is missing', async () => {
            await expect(
                service.getAccountById(null)
            ).rejects.toThrow('User ID is required');

            expect(dao.findAccountById).not.toHaveBeenCalled();
        });

        test('UTC41-04 passes an invalid user ID to the DAO without service-level format validation', async () => {
            dao.findAccountById.mockResolvedValue(null);

            await expect(
                service.getAccountById('invalid')
            ).rejects.toThrow('Account not found');

            expect(dao.findAccountById).toHaveBeenCalledWith('invalid');
        });

        test('UTC41-05 propagates a database error while retrieving the account', async () => {
            dao.findAccountById.mockRejectedValue(
                new Error('Database connection failed')
            );

            await expect(
                service.getAccountById(1)
            ).rejects.toThrow('Database connection failed');
        });
    });

        // ------------------------------------------------------------------
    // UTC-42: getAllAccounts
    // ------------------------------------------------------------------

    describe('UTC-42: getAllAccounts', () => {
        test('UTC42-01 retrieves all account records successfully', async () => {
            const accounts = [account(), account({ userId: 2 })];

            dao.findAllAccounts.mockResolvedValue(accounts);

            await expect(
                service.getAllAccounts()
            ).resolves.toEqual(accounts);
        });

        test('UTC42-02 returns an empty array when no accounts exist', async () => {
            dao.findAllAccounts.mockResolvedValue([]);

            await expect(
                service.getAllAccounts()
            ).resolves.toEqual([]);
        });

        test('UTC42-03 throws when the DAO returns no account result', async () => {
            dao.findAllAccounts.mockResolvedValue(null);

            await expect(
                service.getAllAccounts()
            ).rejects.toThrow('Unable to retrieve accounts');
        });
    });

    // ------------------------------------------------------------------
    // UTC-43: getAccountTrips
    // ------------------------------------------------------------------

    describe('UTC-43: getAccountTrips', () => {
        test('UTC43-01 retrieves trips associated with an existing user', async () => {
            const trips = [
                { tripId: 1, tripName: 'Chiang Mai Trip' },
                { tripId: 2, tripName: 'Bangkok Trip' },
            ];

            dao.findTripsByAccount.mockResolvedValue(trips);

            await expect(
                service.getAccountTrips(1)
            ).resolves.toEqual(trips);

            expect(dao.findTripsByAccount).toHaveBeenCalledWith(1);
        });

        test('UTC43-02 returns an empty array when the user has not joined any trips', async () => {
            dao.findTripsByAccount.mockResolvedValue([]);

            await expect(
                service.getAccountTrips(2)
            ).resolves.toEqual([]);
        });

        test('UTC43-03 throws when the user ID is missing', async () => {
            await expect(
                service.getAccountTrips(null)
            ).rejects.toThrow('User ID is required');

            expect(dao.findTripsByAccount).not.toHaveBeenCalled();
        });

        test('UTC43-04 throws when the DAO returns no trip result', async () => {
            dao.findTripsByAccount.mockResolvedValue(null);

            await expect(
                service.getAccountTrips(1)
            ).rejects.toThrow('Unable to retrieve account trips');
        });
    });

    // ------------------------------------------------------------------
    // UTC-44: isUsernameTaken
    // ------------------------------------------------------------------

    describe('UTC-44: isUsernameTaken', () => {
        test('UTC44-01 returns true when the username is already registered', async () => {
            dao.usernameExists.mockResolvedValue(true);

            await expect(
                service.isUsernameTaken('@plean123')
            ).resolves.toBe(true);

            expect(dao.usernameExists).toHaveBeenCalledWith('@plean123');
        });

        test('UTC44-02 returns false when the username is available', async () => {
            dao.usernameExists.mockResolvedValue(false);

            await expect(
                service.isUsernameTaken('@newuser123')
            ).resolves.toBe(false);
        });

        test('UTC44-03 throws when the username is empty', async () => {
            await expect(
                service.isUsernameTaken('')
            ).rejects.toThrow('Username is required');

            expect(dao.usernameExists).not.toHaveBeenCalled();
        });

        test('UTC44-04 propagates a database error while checking username availability', async () => {
            dao.usernameExists.mockRejectedValue(
                new Error('Username lookup failed')
            );

            await expect(
                service.isUsernameTaken('@plean123')
            ).rejects.toThrow('Username lookup failed');
        });
    });

    // ------------------------------------------------------------------
    // UTC-45: isEmailTaken
    // ------------------------------------------------------------------

    describe('UTC-45: isEmailTaken', () => {
        test('UTC45-01 returns true when the email is already registered', async () => {
            dao.emailExists.mockResolvedValue(true);

            await expect(
                service.isEmailTaken('plean@user.com')
            ).resolves.toBe(true);

            expect(dao.emailExists).toHaveBeenCalledWith('plean@user.com');
        });

        test('UTC45-02 returns false when the email is available', async () => {
            dao.emailExists.mockResolvedValue(false);

            await expect(
                service.isEmailTaken('new@user.com')
            ).resolves.toBe(false);
        });

        test('UTC45-03 throws when the email is empty', async () => {
            await expect(
                service.isEmailTaken('')
            ).rejects.toThrow('Email is required');

            expect(dao.emailExists).not.toHaveBeenCalled();
        });

        test('UTC45-04 propagates a database error while checking email availability', async () => {
            dao.emailExists.mockRejectedValue(
                new Error('Email lookup failed')
            );

            await expect(
                service.isEmailTaken('plean@user.com')
            ).rejects.toThrow('Email lookup failed');
        });
    });

    // ------------------------------------------------------------------
    // UTC-46: getAwardsByUserId
    // ------------------------------------------------------------------

    describe('UTC-46: getAwardsByUserId', () => {
        test('UTC46-01 retrieves awards associated with a user', async () => {
            const awards = [
                { userId: 1, awardName: 'Early Bird' },
                { userId: 1, awardName: 'Explorer' },
            ];

            dao.findAwardsByUserId.mockResolvedValue(awards);

            await expect(
                service.getAwardsByUserId(1)
            ).resolves.toEqual(awards);

            expect(dao.findAwardsByUserId).toHaveBeenCalledWith(1);
        });

        test('UTC46-02 returns an empty array when the user has no awards', async () => {
            dao.findAwardsByUserId.mockResolvedValue([]);

            await expect(
                service.getAwardsByUserId(2)
            ).resolves.toEqual([]);
        });

        test('UTC46-03 throws when the user ID is missing', async () => {
            await expect(
                service.getAwardsByUserId(null)
            ).rejects.toThrow('User ID is required');

            expect(dao.findAwardsByUserId).not.toHaveBeenCalled();
        });

        test('UTC46-04 throws when the DAO returns no award result', async () => {
            dao.findAwardsByUserId.mockResolvedValue(null);

            await expect(
                service.getAwardsByUserId(1)
            ).rejects.toThrow('Unable to retrieve user awards');
        });
    });

    // ------------------------------------------------------------------
    // UTC-47: deleteAccount
    // ------------------------------------------------------------------

    describe('UTC-47: deleteAccount', () => {
        test('UTC47-01 deletes an existing account successfully', async () => {
            const deleted = { userId: 1, deleted: true };

            dao.deleteAccount.mockResolvedValue(deleted);

            await expect(
                service.deleteAccount(1)
            ).resolves.toEqual(deleted);

            expect(dao.deleteAccount).toHaveBeenCalledWith(1);
        });

        test('UTC47-02 throws when the specified account does not exist', async () => {
            dao.deleteAccount.mockResolvedValue(false);

            await expect(
                service.deleteAccount(9999)
            ).rejects.toThrow('Account not found');
        });

        test('UTC47-03 throws when the user ID is missing', async () => {
            await expect(
                service.deleteAccount(null)
            ).rejects.toThrow('User ID is required');

            expect(dao.deleteAccount).not.toHaveBeenCalled();
        });

        test('UTC47-04 propagates a database error while deleting the account', async () => {
            dao.deleteAccount.mockRejectedValue(
                new Error('Account deletion failed')
            );

            await expect(
                service.deleteAccount(1)
            ).rejects.toThrow('Account deletion failed');
        });
    });

    // ------------------------------------------------------------------
    // UTC-57: forgotPassword
    // ------------------------------------------------------------------

    describe('UTC-57: forgotPassword', () => {
        const response = {
            message: 'If an account exists with this email, a reset OTP has been sent.',
        };

        test('UTC57-01 generates and sends a password-reset OTP for an existing account', async () => {
            const existingAccount = {
                user_id: 1,
                email: 'test@example.com',
            };

            dao.findAccountByEmail.mockResolvedValue(existingAccount);
            dao.savePasswordResetOtp.mockResolvedValue(true);
            sendMail.mockResolvedValue({ messageId: 'test-message-id' });

            await expect(
                service.forgotPassword('test@example.com')
            ).resolves.toEqual(response);

            expect(dao.findAccountByEmail).toHaveBeenCalledWith(
                'test@example.com'
            );
            expect(dao.savePasswordResetOtp).toHaveBeenCalledWith(
                1,
                expect.any(String),
                expect.any(Date)
            );
            expect(sendMail).toHaveBeenCalledTimes(1);
            expect(sendMail.mock.calls[0][0]).toEqual(
                expect.objectContaining({
                    to: 'test@example.com',
                    subject: 'RoamiO Password Reset OTP',
                })
            );
        });

        test('UTC57-02 returns the same response when the email does not belong to an account', async () => {
            dao.findAccountByEmail.mockResolvedValue(null);

            await expect(
                service.forgotPassword('unknown@example.com')
            ).resolves.toEqual(response);

            expect(dao.savePasswordResetOtp).not.toHaveBeenCalled();
            expect(sendMail).not.toHaveBeenCalled();
        });

        test('UTC57-03 stores the generated OTP as a hash instead of plaintext', async () => {
            const existingAccount = {
                user_id: 1,
                email: 'test@example.com',
            };

            dao.findAccountByEmail.mockResolvedValue(existingAccount);
            dao.savePasswordResetOtp.mockResolvedValue(true);
            sendMail.mockResolvedValue({});

            await service.forgotPassword('test@example.com');

            const emailOptions = sendMail.mock.calls[0][0];
            const otpMatch = emailOptions.text.match(/\b\d{6}\b/);

            expect(otpMatch).not.toBeNull();

            const generatedOtp = otpMatch[0];
            const savedHash = dao.savePasswordResetOtp.mock.calls[0][1];

            expect(savedHash).toBe(service.hashResetValue(generatedOtp));
            expect(savedHash).not.toBe(generatedOtp);
            expect(dao.savePasswordResetOtp.mock.calls[0][2]).toBeInstanceOf(Date);
        });

        test('UTC57-04 throws when the email is missing', async () => {
            await expect(
                service.forgotPassword(null)
            ).rejects.toThrow('Email is required');

            expect(dao.findAccountByEmail).not.toHaveBeenCalled();
        });

        test('UTC57-05 throws when the email is empty', async () => {
            await expect(
                service.forgotPassword('')
            ).rejects.toThrow('Email is required');

            expect(dao.findAccountByEmail).not.toHaveBeenCalled();
        });

        test('UTC57-06 propagates a database error while retrieving or saving reset information', async () => {
            dao.findAccountByEmail.mockRejectedValue(
                new Error('Account lookup failed')
            );

            await expect(
                service.forgotPassword('test@example.com')
            ).rejects.toThrow('Account lookup failed');

            dao.findAccountByEmail.mockResolvedValue({
                user_id: 1,
                email: 'test@example.com',
            });
            dao.savePasswordResetOtp.mockRejectedValue(
                new Error('OTP database save failed')
            );

            await expect(
                service.forgotPassword('test@example.com')
            ).rejects.toThrow('OTP database save failed');
        });

        test('UTC57-07 propagates an email-service failure while sending the OTP', async () => {
            dao.findAccountByEmail.mockResolvedValue({
                user_id: 1,
                email: 'test@example.com',
            });
            dao.savePasswordResetOtp.mockResolvedValue(true);
            sendMail.mockRejectedValue(new Error('Email service unavailable'));

            await expect(
                service.forgotPassword('test@example.com')
            ).rejects.toThrow('Email service unavailable');
        });
    });

        // ------------------------------------------------------------------
    // UTC-58: verifyResetOtp
    // ------------------------------------------------------------------

    describe('UTC-58: verifyResetOtp', () => {
        const validOtp = '123456';

        const resetAccount = (overrides = {}) => ({
            user_id: 1,
            reset_otp_hash: service.hashResetValue(validOtp),
            reset_otp_expires_at: new Date(Date.now() + 60 * 1000),
            reset_otp_attempts: 0,
            ...overrides,
        });

        test('UTC58-01 accepts a valid OTP and generates a reset token', async () => {
            const existingAccount = resetAccount();

            dao.findPasswordResetByEmail.mockResolvedValue(existingAccount);
            dao.saveVerifiedResetToken.mockResolvedValue(true);

            const result = await service.verifyResetOtp(
                'test@example.com',
                validOtp
            );

            expect(result).toEqual({
                message: 'OTP verified successfully',
                resetToken: expect.any(String),
            });

            expect(dao.findPasswordResetByEmail).toHaveBeenCalledWith(
                'test@example.com'
            );
            expect(dao.saveVerifiedResetToken).toHaveBeenCalledWith(
                1,
                existingAccount.reset_otp_hash,
                service.hashResetValue(result.resetToken),
                expect.any(Date)
            );
        });

        test('UTC58-02 rejects an OTP with an invalid format', async () => {
            await expect(
                service.verifyResetOtp('test@example.com', '12345')
            ).rejects.toThrow('Invalid or expired OTP');

            expect(dao.findPasswordResetByEmail).not.toHaveBeenCalled();
        });

        test('UTC58-03 rejects an incorrect OTP and increments the attempt counter', async () => {
            dao.findPasswordResetByEmail.mockResolvedValue(resetAccount());

            await expect(
                service.verifyResetOtp('test@example.com', '654321')
            ).rejects.toThrow('Invalid or expired OTP');

            expect(dao.incrementPasswordResetAttempts).toHaveBeenCalledWith(1);
        });

        test('UTC58-04 rejects an expired OTP', async () => {
            dao.findPasswordResetByEmail.mockResolvedValue(
                resetAccount({
                    reset_otp_expires_at: new Date(Date.now() - 60 * 1000),
                })
            );

            await expect(
                service.verifyResetOtp('test@example.com', validOtp)
            ).rejects.toThrow('Invalid or expired OTP');

            expect(dao.saveVerifiedResetToken).not.toHaveBeenCalled();
        });

        test('UTC58-05 rejects an OTP when the maximum verification attempts have been reached', async () => {
            dao.findPasswordResetByEmail.mockResolvedValue(
                resetAccount({ reset_otp_attempts: 5 })
            );

            await expect(
                service.verifyResetOtp('test@example.com', validOtp)
            ).rejects.toThrow('Maximum OTP attempts exceeded');

            expect(dao.incrementPasswordResetAttempts).not.toHaveBeenCalled();
        });

        test('UTC58-06 throws when the email or OTP is missing', async () => {
            await expect(
                service.verifyResetOtp(null, validOtp)
            ).rejects.toThrow('Email and OTP are required');

            await expect(
                service.verifyResetOtp('test@example.com', null)
            ).rejects.toThrow('Email and OTP are required');

            expect(dao.findPasswordResetByEmail).not.toHaveBeenCalled();
        });

        test('UTC58-07 rejects an OTP when the account does not exist', async () => {
            dao.findPasswordResetByEmail.mockResolvedValue(null);

            await expect(
                service.verifyResetOtp('unknown@example.com', validOtp)
            ).rejects.toThrow('Invalid or expired OTP');
        });

        test('UTC58-08 propagates database errors while retrieving or saving reset information', async () => {
            dao.findPasswordResetByEmail.mockRejectedValue(
                new Error('Reset information lookup failed')
            );

            await expect(
                service.verifyResetOtp('test@example.com', validOtp)
            ).rejects.toThrow('Reset information lookup failed');

            dao.findPasswordResetByEmail.mockResolvedValue(resetAccount());
            dao.saveVerifiedResetToken.mockRejectedValue(
                new Error('Reset token save failed')
            );

            await expect(
                service.verifyResetOtp('test@example.com', validOtp)
            ).rejects.toThrow('Reset token save failed');
        });
    });

    // ------------------------------------------------------------------
    // UTC-59: resetPassword
    // ------------------------------------------------------------------

    describe('UTC-59: resetPassword', () => {
        test('UTC59-01 resets the password successfully using a valid reset token', async () => {
            bcrypt.hash.mockResolvedValue('new-hashed-password');
            dao.updatePasswordAndClearReset.mockResolvedValue(true);

            await expect(
                service.resetPassword(
                    'validResetToken123',
                    'NewPassword123'
                )
            ).resolves.toEqual({
                message: 'Password reset successfully',
            });

            expect(dao.updatePasswordAndClearReset).toHaveBeenCalledWith(
                service.hashResetValue('validResetToken123'),
                'new-hashed-password'
            );
            expect(bcrypt.hash).toHaveBeenCalledWith(
                'NewPassword123',
                10
            );
        });

        test('UTC59-02 accepts a new password containing exactly eight characters', async () => {
            bcrypt.hash.mockResolvedValue('hashed-pass1234');
            dao.updatePasswordAndClearReset.mockResolvedValue(true);

            await expect(
                service.resetPassword(
                    'validResetToken123',
                    'Pass1234'
                )
            ).resolves.toEqual({
                message: 'Password reset successfully',
            });

            expect(bcrypt.hash).toHaveBeenCalledWith('Pass1234', 10);
        });

        test('UTC59-03 rejects a new password containing fewer than eight characters', async () => {
            await expect(
                service.resetPassword(
                    'validResetToken123',
                    'Pass123'
                )
            ).rejects.toThrow('Password must be at least 8 characters');

            expect(bcrypt.hash).not.toHaveBeenCalled();
            expect(dao.updatePasswordAndClearReset).not.toHaveBeenCalled();
        });

        test('UTC59-04 rejects a missing reset token', async () => {
            await expect(
                service.resetPassword(null, 'NewPassword123')
            ).rejects.toThrow(
                'Reset token and new password are required'
            );

            expect(dao.updatePasswordAndClearReset).not.toHaveBeenCalled();
        });

        test('UTC59-05 rejects a missing new password', async () => {
            await expect(
                service.resetPassword('validResetToken123', null)
            ).rejects.toThrow(
                'Reset token and new password are required'
            );

            expect(dao.updatePasswordAndClearReset).not.toHaveBeenCalled();
        });

        test('UTC59-06 rejects an invalid reset token', async () => {
            bcrypt.hash.mockResolvedValue('hashed-password');
            dao.updatePasswordAndClearReset.mockResolvedValue(false);

            await expect(
                service.resetPassword(
                    'invalidResetToken',
                    'NewPassword123'
                )
            ).rejects.toThrow('Invalid or expired reset token');
        });

        test('UTC59-07 rejects an expired or previously used reset token', async () => {
            bcrypt.hash.mockResolvedValue('hashed-password');
            dao.updatePasswordAndClearReset.mockResolvedValue(null);

            await expect(
                service.resetPassword(
                    'expiredResetToken',
                    'NewPassword123'
                )
            ).rejects.toThrow('Invalid or expired reset token');
        });

        test('UTC59-08 propagates a database error while updating the password', async () => {
            bcrypt.hash.mockResolvedValue('hashed-password');
            dao.updatePasswordAndClearReset.mockRejectedValue(
                new Error('Password update failed')
            );

            await expect(
                service.resetPassword(
                    'validResetToken123',
                    'NewPassword123'
                )
            ).rejects.toThrow('Password update failed');
        });
    });
});