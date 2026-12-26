import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { JwtInspector } from './jwt-inspector';

describe('JwtInspector', () => {
  let fixture: ComponentFixture<JwtInspector>;
  let component: JwtInspector;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JwtInspector],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    const created = instanceService.open('jwt-inspector');

    fixture = TestBed.createComponent(JwtInspector);
    component = fixture.componentInstance;
    component.instanceId = created.id;
    fixture.detectChanges();
  });

  it('inspects valid JWT tokens and reports malformed segment errors', () => {
    component.inspectInput.set('not-a-valid-jwt');
    component.inspect();
    expect(component.inspectError()).toContain('3 parts');

    component.inspectInput.set(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiYWRtaW4iOnRydWV9.dyt0CoTl4WoVjAHI9Q_CwSKhl6d_9rhM3NrXuJttkao',
    );
    component.inspect();
    expect(component.inspectError()).toBe('');
    expect(component.inspection()?.algorithm).toBe('HS256');
  });

  it('builds and verifies an HS384 token across Builder and Verify tabs', async () => {
    component.buildAlgorithm.set('HS384');
    component.buildSecret.set('my-secret-384');
    component.buildPayload.set('{"sub":"u1","role":"tester"}');

    await component.build();
    expect(component.buildError()).toBe('');
    expect(component.builtToken().split('.').length).toBe(3);

    component.verifyTokenInput.set(component.builtToken());
    component.verifySecretInput.set('my-secret-384');
    await component.verify();
    expect(component.verificationResult()?.valid).toBe(true);
    expect(component.verificationResult()?.payload?.['role']).toBe('tester');
  });

  it('does not restore or persist JWT tokens, payloads, or signing secrets', async () => {
    component.inspectInput.set('private.jwt.token');
    component.buildSecret.set('signing-secret');
    component.buildPayload.set('{"email":"private@example.com"}');
    component.verifyTokenInput.set('verify.jwt.token');
    component.verifySecretInput.set('verification-secret');
    component.compareTokenA.set('compare-a.jwt.token');
    component.compareTokenB.set('compare-b.jwt.token');
    component.builtToken.set('generated.jwt.token');

    fixture.detectChanges();
    await fixture.whenStable();

    const savedState = instanceService.activeInstance()?.state;
    expect(savedState?.input).toMatchObject({
      inspectToken: '',
      buildSecret: '',
      buildPayload: '',
      verifyTokenInput: '',
      verifySecretInput: '',
      compareTokenA: '',
      compareTokenB: '',
    });
    expect(savedState?.output['builtToken']).toBe('');

    const instanceId = component.instanceId;
    fixture.destroy();
    instanceService.updateState(instanceId, {
      input: {
        inspectToken: 'old.jwt.token',
        buildSecret: 'old-secret',
        buildPayload: '{"token":"old"}',
        verifyTokenInput: 'old.verify.token',
        verifySecretInput: 'old-verify-secret',
        compareTokenA: 'old-a.jwt.token',
        compareTokenB: 'old-b.jwt.token',
      },
      output: { builtToken: 'old.signed.token' },
    });
    fixture = TestBed.createComponent(JwtInspector);
    component = fixture.componentInstance;
    component.instanceId = instanceId;
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.inspectInput()).toBe('');
    expect(component.buildSecret()).toBe('');
    expect(component.buildPayload()).toBe('');
    expect(component.verifyTokenInput()).toBe('');
    expect(component.verifySecretInput()).toBe('');
    expect(component.compareTokenA()).toBe('');
    expect(component.compareTokenB()).toBe('');
    expect(component.builtToken()).toBe('');
  });
});
