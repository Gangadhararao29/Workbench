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

  it('persists and restores JWT tokens, payloads, and signing secrets in tool state', async () => {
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
      inspectToken: 'private.jwt.token',
      buildSecret: 'signing-secret',
      buildPayload: '{"email":"private@example.com"}',
      verifyTokenInput: 'verify.jwt.token',
      verifySecretInput: 'verification-secret',
      compareTokenA: 'compare-a.jwt.token',
      compareTokenB: 'compare-b.jwt.token',
    });
    expect(savedState?.output['builtToken']).toBe('generated.jwt.token');

    const instanceId = component.instanceId;
    fixture.destroy();
    fixture = TestBed.createComponent(JwtInspector);
    component = fixture.componentInstance;
    component.instanceId = instanceId;
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.inspectInput()).toBe('private.jwt.token');
    expect(component.buildSecret()).toBe('signing-secret');
    expect(component.buildPayload()).toBe('{"email":"private@example.com"}');
    expect(component.verifyTokenInput()).toBe('verify.jwt.token');
    expect(component.verifySecretInput()).toBe('verification-secret');
    expect(component.compareTokenA()).toBe('compare-a.jwt.token');
    expect(component.compareTokenB()).toBe('compare-b.jwt.token');
    expect(component.builtToken()).toBe('generated.jwt.token');
  });
});
