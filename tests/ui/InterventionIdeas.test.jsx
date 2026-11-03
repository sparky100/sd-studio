import React from 'react';
import {test,expect,vi,afterEach}from'vitest';
import{render,screen,fireEvent,cleanup}from'@testing-library/react';
import InterventionIdeas from '../../src/ui/execute/InterventionIdeas.jsx';
afterEach(cleanup);
const model={stocks:[],flows:[{id:'f',name:'delivery',equation:'10 / build_time'}],auxiliaries:[],constants:[{id:'t',name:'build_time',value:4,units:'years'}]};
test('reviews an explicit change without saving or running',()=>{
 const review=vi.fn();render(<InterventionIdeas model={model} scenarios={[]} onReview={review} onSelectExisting={vi.fn()}/>);
 fireEvent.click(screen.getByText('What might Donella say?'));const button=screen.getByRole('button',{name:'Review scenario'});expect(button.disabled).toBe(true);fireEvent.change(screen.getByLabelText('Comparison value for build_time'),{target:{value:'2'}});fireEvent.click(button);expect(review).toHaveBeenCalledWith(expect.objectContaining({overrides:{t:2}}));
});
test('existing experiments are selected rather than recreated',()=>{
 const select=vi.fn(),review=vi.fn();render(<InterventionIdeas model={model} scenarios={[{id:'s',name:'Faster',overrides:{t:2}}]} onReview={review} onSelectExisting={select}/>);fireEvent.click(screen.getByText('What might Donella say?'));fireEvent.click(screen.getByRole('button',{name:'Include Faster in comparison'}));expect(select).toHaveBeenCalledWith('s');expect(review).not.toHaveBeenCalled();
});
test('view-only users cannot create experiments',()=>{
 const review=vi.fn();render(<InterventionIdeas model={model} scenarios={[]} viewOnly onReview={review} onSelectExisting={vi.fn()}/>);fireEvent.click(screen.getByText('What might Donella say?'));fireEvent.change(screen.getByLabelText('Comparison value for build_time'),{target:{value:'2'}});const button=screen.getByRole('button',{name:'Review scenario'});expect(button.disabled).toBe(true);fireEvent.click(button);expect(review).not.toHaveBeenCalled();
});
