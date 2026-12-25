import { FormBuilder } from '@angular/forms';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  it('authenticates members with only their unique ID and password', () => {
    const loginService = {
      loginWithKeycloak: jasmine.createSpy('loginWithKeycloak').and.returnValue(
        of({})
      ),
    };
    const component = new LoginComponent(
      { navigate: jasmine.createSpy('navigate') } as any,
      new FormBuilder(),
      loginService as any,
      { setAuthData: jasmine.createSpy('setAuthData') } as any
    );

    expect(component.memberLoginForm.get('fullName')).toBeNull();
    component.memberLoginForm.setValue({
      uniqueLoginId: '123456',
      password: 'password',
    });

    component.onMemberLogin();

    expect(loginService.loginWithKeycloak).toHaveBeenCalledOnceWith(
      '123456',
      'password'
    );
  });
});
