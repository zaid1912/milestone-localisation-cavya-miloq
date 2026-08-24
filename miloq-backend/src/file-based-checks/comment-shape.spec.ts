import { FileBasedChecksService } from './file-based-checks.service';
import {
  encryptComment,
  decryptComment,
} from '../common/crypto/crypto-records';

const service = new FileBasedChecksService(
  null as any,
  null as any,
  null as any,
);
const transformComment = (row: any) => (service as any).transformComment(row);
const transformCheck = (check: any) => (service as any).transformCheck(check);

const OWNER = 'owner-user-id';
const COMMENTER = 'a-different-user-id';

const storedRow = (content: string, key: string) =>
  encryptComment(
    {
      id: 'c1',
      check_id: 'chk1',
      user_id: COMMENTER,
      content,
      created_at: new Date('2026-08-24T10:00:00.000Z'),
      updated_at: new Date('2026-08-24T10:00:00.000Z'),
    },
    key,
  );

describe('file-based check comments - shape returned to the client', () => {
  it('exposes createdAt, not created_at', () => {
    const out = transformComment(storedRow('looks good', OWNER));
    expect(out.createdAt).toEqual(new Date('2026-08-24T10:00:00.000Z'));
    expect(new Date(out.createdAt).toString()).not.toBe('Invalid Date');
    expect(out).not.toHaveProperty('created_at');
  });

  it('maps the remaining columns to camelCase', () => {
    const out = transformComment(storedRow('looks good', OWNER));
    expect(out.checkId).toBe('chk1');
    expect(out.userId).toBe(COMMENTER);
    expect(out).not.toHaveProperty('check_id');
    expect(out).not.toHaveProperty('user_id');
  });

  it('returns readable content once decrypted', () => {
    const row = storedRow('please follow the term list', OWNER);
    expect(row.content).toMatch(/^U2FsdGVkX1/); // stored encrypted
    const out = transformComment(decryptComment(row, OWNER));
    expect(out.content).toBe('please follow the term list');
  });

  it('round-trips when the commenter is not the run owner', () => {
    // The write must key on the owner, because that is what the reads use.
    const row = storedRow('from a teammate', OWNER);
    expect(decryptComment(row, OWNER).content).toBe('from a teammate');
  });

  it('a comment keyed on the commenter cannot be read back by the owner', () => {
    // Pins the old defect: encrypting with COMMENTER and decrypting with
    // OWNER does not recover the text.
    const wronglyKeyed = storedRow('from a teammate', COMMENTER);
    expect(decryptComment(wronglyKeyed, OWNER).content).not.toBe(
      'from a teammate',
    );
  });

  it('transforms comments embedded in a check', () => {
    const check = {
      id: 'chk1',
      check_run_id: 'run1',
      segment_order: 3,
      check_category: 'TERMINOLOGY',
      check_type: 'terminology_mismatch',
      description: 'd',
      source_text: 's',
      target_text: 't',
      created_at: new Date('2026-08-24T10:00:00.000Z'),
      updated_at: new Date('2026-08-24T10:00:00.000Z'),
      file_based_check_comments: [
        decryptComment(storedRow('embedded note', OWNER), OWNER),
      ],
    };
    const [comment] = transformCheck(check).file_based_check_comments;
    expect(comment.content).toBe('embedded note');
    expect(comment.createdAt).toEqual(new Date('2026-08-24T10:00:00.000Z'));
    expect(comment).not.toHaveProperty('created_at');
  });

  it('leaves a check without loaded comments alone', () => {
    const check = {
      id: 'chk1',
      created_at: new Date(),
      updated_at: new Date(),
    };
    expect(transformCheck(check).file_based_check_comments).toBeUndefined();
  });
});
