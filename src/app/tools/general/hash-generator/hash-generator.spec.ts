import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { HashGenerator } from './hash-generator';

describe('HashGenerator', () => {
  let fixture: ComponentFixture<HashGenerator>;
  let component: HashGenerator;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HashGenerator],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('hash-generator');

    fixture = TestBed.createComponent(HashGenerator);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('computes MD5 and SHA digests and toggles uppercase hex', async () => {
    component.inputText.set('abc');
    component.outputFormat.set('hex');
    component.uppercase.set(true);
    await component.recompute();

    const md5Row = component.hashes().find((r) => r.algorithm === 'MD5');
    const shaRow = component.hashes().find((r) => r.algorithm === 'SHA-256');
    expect(md5Row?.value).toBe('900150983CD24FB0D6963F7D28E17F72');
    expect(shaRow?.value).toBe('BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD');
  });

  it('persists the HMAC secret key in local tool state', async () => {
    component.hmacKey.set('private-hmac-key');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(instanceService.activeInstance()?.state.input['hmacKey']).toBe('private-hmac-key');
    expect(component.hmacKey()).toBe('private-hmac-key');
  });
});
